import { initializeApp, cert, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Errors } from '../utils/AppError.js';
import { User } from '../models/User.js';

let firebaseAppInstance = null;

function buildFirebaseCredential() {
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    let parsed;
    try {
      parsed = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON');
    }
    if (typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return cert(parsed);
  }

  if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    return cert({
      projectId: env.FIREBASE_PROJECT_ID,
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    });
  }

  return null;
}

export function getFirebaseApp() {
  if (firebaseAppInstance) return firebaseAppInstance;
  if (getApps().length > 0) {
    firebaseAppInstance = getApp();
    return firebaseAppInstance;
  }

  const credential = buildFirebaseCredential();
  if (!credential) {
    return null;
  }

  firebaseAppInstance = initializeApp({ credential });
  return firebaseAppInstance;
}

export function getFirebaseAuth() {
  const app = getFirebaseApp();
  if (!app) return null;
  return getAuth(app);
}

export function resetFirebaseApp() {
  firebaseAppInstance = null;
}

export function extractBearerToken(authHeader) {
  if (typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

export function parseTestStubToken(token) {
  if (typeof token !== 'string' || !token.startsWith('test:')) return null;
  const parts = token.slice('test:'.length).split(':');
  if (parts.length < 2) return null;

  const uid = parts[0].trim();
  const email = parts[1].trim().toLowerCase();
  let emailVerified = false;
  let nameParts = parts.slice(2);
  const lastPart = nameParts[nameParts.length - 1]?.trim().toLowerCase();
  if (lastPart === 'verified' || lastPart === 'unverified') {
    emailVerified = lastPart === 'verified';
    nameParts = nameParts.slice(0, -1);
  }
  const rawName = nameParts.join(':').trim();
  const name = rawName || email.split('@')[0];

  if (!uid || !email || !email.includes('@') || !name) return null;
  return { uid, email, name, emailVerified };
}

export function isConfiguredAdminEmail(email, emailVerified) {
  if (!emailVerified || !email) return false;
  const normalized = String(email).trim().toLowerCase();
  return Array.isArray(env.adminEmails) && env.adminEmails.includes(normalized);
}

export function toRequestUser(userDoc) {
  const raw = typeof userDoc.toJSON === 'function' ? userDoc.toJSON() : userDoc;
  return {
    id: String(raw.id ?? raw._id),
    firebaseUid: raw.firebaseUid,
    name: raw.name,
    email: raw.email,
    course: raw.course ?? '',
    semester: raw.semester ?? '',
    timezone: raw.timezone ?? 'Asia/Kolkata',
    attendanceThreshold: raw.attendanceThreshold ?? 75,
    ragDocVersion: raw.ragDocVersion ?? 1,
    useGeneralFallback: raw.useGeneralFallback !== false,
    role: raw.role === 'admin' ? 'admin' : 'student',
    isBlocked: Boolean(raw.isBlocked),
    dailyAiLimit: raw.dailyAiLimit ?? null,
  };
}

async function verifyToken(token) {
  // Defense-in-depth: verify NODE_ENV is not production inside the stub branch itself.
  if (
    env.NODE_ENV !== 'production' &&
    process.env.NODE_ENV !== 'production' &&
    env.stubsEnabled &&
    token.startsWith('test:')
  ) {
    const stubClaims = parseTestStubToken(token);
    if (!stubClaims) {
      throw Errors.unauthorized('Malformed test authentication token');
    }
    return stubClaims;
  }

  // Real Firebase JWTs cannot contain internal whitespace.
  if (/\s/.test(token)) {
    throw Errors.unauthorized('Malformed authentication token');
  }

  let auth;
  try {
    auth = getFirebaseAuth();
  } catch (err) {
    logger.error({ err }, 'Failed to initialize Firebase Admin SDK');
    throw Errors.unauthorized('Authentication service unavailable');
  }

  if (!auth) {
    logger.error('Firebase Admin credentials are not configured');
    throw Errors.unauthorized('Authentication service unavailable');
  }

  let decoded;
  try {
    decoded = await auth.verifyIdToken(token);
  } catch (err) {
    if (err?.code === 'auth/id-token-expired') {
      throw Errors.unauthorized('Authentication token has expired');
    }
    if (err?.code === 'auth/id-token-revoked') {
      throw Errors.unauthorized('Authentication token has been revoked');
    }
    throw Errors.unauthorized('Invalid authentication token');
  }

  if (!decoded?.uid || !decoded?.email) {
    throw Errors.unauthorized('Authentication token is missing required claims');
  }

  const email = String(decoded.email).trim().toLowerCase();
  const name =
    String(decoded.name || '')
      .trim()
      .slice(0, 120) ||
    email.split('@')[0] ||
    'Student';

  return {
    uid: String(decoded.uid).trim(),
    email,
    name,
    emailVerified: decoded.email_verified === true,
  };
}

async function upsertUser({ uid, email, name, emailVerified = false }) {
  const shouldGrantAdmin = isConfiguredAdminEmail(email, emailVerified);
  let user;
  try {
    user = await User.findOneAndUpdate(
      { firebaseUid: uid },
      {
        $setOnInsert: {
          firebaseUid: uid,
          email,
          name: name.slice(0, 120),
          course: '',
          semester: '',
          timezone: env.DEFAULT_TIMEZONE,
          attendanceThreshold: env.ATTENDANCE_WARN_THRESHOLD,
          ragDocVersion: 1,
        },
        // Never include the same field in both $setOnInsert and $set (MongoDB error code 40).
        ...(shouldGrantAdmin ? { $set: { role: 'admin' } } : {}),
      },
      {
        upsert: true,
        returnDocument: 'after',
        setDefaultsOnInsert: true,
      },
    );
  } catch (err) {
    // Handle concurrent first-request upsert race on unique firebaseUid index,
    // or link an existing verified-email account across auth providers (e.g. Google <-> password).
    if (err?.code === 11000) {
      const existingByUid = await User.findOne({ firebaseUid: uid });
      if (existingByUid) {
        user = existingByUid;
      } else {
        const isEmailDuplicate =
          Boolean(err?.keyPattern?.email) ||
          Boolean(err?.keyValue?.email) ||
          /dup key.*email/i.test(String(err?.message || '')) ||
          /index:\s*email/i.test(String(err?.message || ''));

        if (isEmailDuplicate) {
          if (emailVerified === true) {
            const linked = await User.findOneAndUpdate(
              { email },
              {
                $set: {
                  firebaseUid: uid,
                  ...(shouldGrantAdmin ? { role: 'admin' } : {}),
                },
              },
              { returnDocument: 'after' },
            );
            if (linked) user = linked;
          } else {
            throw Errors.conflict(
              'An account with this email already exists. Please verify your email or sign in with your original provider.',
            );
          }
        }
      }
    }
    if (!user) throw err;
  }

  // Ensure existing user with verified ADMIN_EMAILS claim is promoted (never demote script-granted admins)
  if (user && shouldGrantAdmin && user.role !== 'admin') {
    user = await User.findByIdAndUpdate(
      user._id,
      { $set: { role: 'admin' } },
      { returnDocument: 'after' },
    );
  }

  return user;
}

export async function authenticate(req, _res, next) {
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      return next(Errors.unauthorized('Missing or malformed Authorization header'));
    }

    const claims = await verifyToken(token);
    const user = await upsertUser(claims);
    if (!user) {
      return next(Errors.unauthorized('Failed to resolve authenticated user'));
    }

    if (user.isBlocked) {
      return next(Errors.forbidden('Your account has been blocked by an administrator.'));
    }

    // Throttled lastActiveAt update (non-blocking best effort)
    const now = Date.now();
    const lastActive = user.lastActiveAt ? new Date(user.lastActiveAt).getTime() : 0;
    if (now - lastActive > 5 * 60 * 1000 && typeof User.updateOne === 'function') {
      User.updateOne({ _id: user._id }, { $set: { lastActiveAt: new Date(now) } }).catch(() => {});
    }

    req.user = toRequestUser(user);
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireAdmin(req, _res, next) {
  if (!req.user) {
    return next(Errors.unauthorized('Authentication required'));
  }
  if (req.user.role !== 'admin') {
    return next(Errors.forbidden('Administrator access required'));
  }
  return next();
}
