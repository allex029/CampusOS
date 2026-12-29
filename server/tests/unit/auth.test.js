import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import mongoose from 'mongoose';
import multer from 'multer';

const firebaseMocks = vi.hoisted(() => ({
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
  cert: vi.fn((cred) => ({ __cert: cred })),
  getApps: vi.fn(() => []),
  getApp: vi.fn(() => ({ name: '[DEFAULT]' })),
  verifyIdToken: vi.fn(),
  getAuth: vi.fn(() => ({ verifyIdToken: firebaseMocks.verifyIdToken })),
}));

vi.mock('firebase-admin/app', () => ({
  initializeApp: firebaseMocks.initializeApp,
  cert: firebaseMocks.cert,
  getApps: firebaseMocks.getApps,
  getApp: firebaseMocks.getApp,
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: firebaseMocks.getAuth,
}));

import { User, normalizeUser } from '../../src/models/User.js';
import {
  authenticate,
  extractBearerToken,
  parseTestStubToken,
  resetFirebaseApp,
} from '../../src/middleware/auth.js';
import {
  withUserScope,
  assertOwnership,
  requireOwnedResource,
} from '../../src/middleware/ownership.js';
import {
  isOriginAllowed,
  buildCorsOptions,
  buildHelmetOptions,
} from '../../src/middleware/security.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';
import { isValidTimeZone, updateProfileSchema } from '../../src/validators/auth.validator.js';
import { env } from '../../src/config/env.js';
import { AppError } from '../../src/utils/AppError.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('User model', () => {
  it('applies schema defaults, lowercases email, trims strings, and transforms toJSON', async () => {
    const doc = new User({
      firebaseUid: '  fb-123  ',
      name: '  Aarav Sharma  ',
      email: '  AARAV@EXAMPLE.COM  ',
    });

    await expect(doc.validate()).resolves.toBeUndefined();
    const json = doc.toJSON();
    expect(json.id).toBe(String(doc._id));
    expect(json._id).toBeUndefined();
    expect(json.__v).toBeUndefined();
    expect(json.firebaseUid).toBe('fb-123');
    expect(json.name).toBe('Aarav Sharma');
    expect(json.email).toBe('aarav@example.com');
    expect(json.course).toBe('');
    expect(json.semester).toBe('');
    expect(json.timezone).toBe('Asia/Kolkata');
    expect(json.attendanceThreshold).toBe(75);
    expect(json.ragDocVersion).toBe(1);
    expect(doc.collection.name).toBe('users');
  });

  it('rejects invalid timezone and out-of-range attendanceThreshold', async () => {
    const badTz = new User({
      firebaseUid: 'fb-1',
      name: 'Test',
      email: 'test@example.com',
      timezone: 'Mars/Olympus',
    });
    await expect(badTz.validate()).rejects.toMatchObject({
      errors: { timezone: expect.anything() },
    });

    const lowThreshold = new User({
      firebaseUid: 'fb-2',
      name: 'Test',
      email: 'test2@example.com',
      attendanceThreshold: 0,
    });
    await expect(lowThreshold.validate()).rejects.toMatchObject({
      errors: { attendanceThreshold: expect.anything() },
    });

    const highThreshold = new User({
      firebaseUid: 'fb-3',
      name: 'Test',
      email: 'test3@example.com',
      attendanceThreshold: 101,
    });
    await expect(highThreshold.validate()).rejects.toMatchObject({
      errors: { attendanceThreshold: expect.anything() },
    });
  });

  it('normalizes plain objects consistently', () => {
    const id = new mongoose.Types.ObjectId();
    const normalized = normalizeUser({
      _id: id,
      firebaseUid: 'uid-1',
      name: 'Neha',
      email: 'neha@example.com',
    });
    expect(normalized).toEqual({
      id: String(id),
      firebaseUid: 'uid-1',
      name: 'Neha',
      email: 'neha@example.com',
      course: '',
      semester: '',
      timezone: 'Asia/Kolkata',
      attendanceThreshold: 75,
      ragDocVersion: 1,
      useGeneralFallback: true,
      role: 'student',
      isBlocked: false,
      blockedReason: '',
      blockedAt: null,
      dailyAiLimit: null,
      lastActiveAt: null,
    });
  });
});

describe('auth.validator', () => {
  it('validates IANA timezones accurately', () => {
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidTimeZone('Asia/Calcutta')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Etc/UTC')).toBe(true);
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('Europe/London')).toBe(true);

    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('IST')).toBe(false);
    expect(isValidTimeZone('+05:30')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone(null)).toBe(false);
  });

  it('accepts valid profile updates and rejects unknown fields', () => {
    const ok = updateProfileSchema.safeParse({
      name: '  Maya  ',
      course: 'B.Tech CSE',
      semester: '6',
      timezone: 'Asia/Kolkata',
      attendanceThreshold: 80,
    });
    expect(ok.success).toBe(true);
    expect(ok.data.name).toBe('Maya');

    const massAssign = updateProfileSchema.safeParse({ ragDocVersion: 99 });
    expect(massAssign.success).toBe(false);

    const badThreshold = updateProfileSchema.safeParse({ attendanceThreshold: 120 });
    expect(badThreshold.success).toBe(false);
  });
});

describe('auth middleware', () => {
  const originalEnvState = {
    NODE_ENV: env.NODE_ENV,
    stubsEnabled: env.stubsEnabled,
    FIREBASE_SERVICE_ACCOUNT_JSON: env.FIREBASE_SERVICE_ACCOUNT_JSON,
    FIREBASE_PROJECT_ID: env.FIREBASE_PROJECT_ID,
    FIREBASE_CLIENT_EMAIL: env.FIREBASE_CLIENT_EMAIL,
    FIREBASE_PRIVATE_KEY: env.FIREBASE_PRIVATE_KEY,
    processNodeEnv: process.env.NODE_ENV,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetFirebaseApp();
    firebaseMocks.getApps.mockReturnValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.NODE_ENV = originalEnvState.NODE_ENV;
    env.stubsEnabled = originalEnvState.stubsEnabled;
    env.FIREBASE_SERVICE_ACCOUNT_JSON = originalEnvState.FIREBASE_SERVICE_ACCOUNT_JSON;
    env.FIREBASE_PROJECT_ID = originalEnvState.FIREBASE_PROJECT_ID;
    env.FIREBASE_CLIENT_EMAIL = originalEnvState.FIREBASE_CLIENT_EMAIL;
    env.FIREBASE_PRIVATE_KEY = originalEnvState.FIREBASE_PRIVATE_KEY;
    process.env.NODE_ENV = originalEnvState.processNodeEnv;
  });

  it('extracts bearer tokens safely', () => {
    expect(extractBearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(extractBearerToken('bearer test:1:a@b.com:Alice Smith')).toBe(
      'test:1:a@b.com:Alice Smith',
    );
    expect(extractBearerToken('Basic abc')).toBeNull();
    expect(extractBearerToken('Bearer   ')).toBeNull();
    expect(extractBearerToken(undefined)).toBeNull();
  });

  it('parses test stub tokens and rejects malformed ones', () => {
    expect(parseTestStubToken('test:u1:Alice@Example.com:Alice Smith')).toEqual({
      uid: 'u1',
      email: 'alice@example.com',
      name: 'Alice Smith',
      emailVerified: false,
    });
    expect(parseTestStubToken('test:u1:alice@example.com:Name:With:Colons')).toEqual({
      uid: 'u1',
      email: 'alice@example.com',
      name: 'Name:With:Colons',
      emailVerified: false,
    });
    expect(parseTestStubToken('test:u1:alice@example.com')).toEqual({
      uid: 'u1',
      email: 'alice@example.com',
      name: 'alice',
      emailVerified: false,
    });
    expect(parseTestStubToken('test:onlyuid')).toBeNull();
    expect(parseTestStubToken('test:u1:not-an-email:Name')).toBeNull();
    expect(parseTestStubToken('not-a-stub')).toBeNull();
  });

  it('fails closed with 401 when Authorization header is missing', async () => {
    const req = { headers: {} };
    const next = vi.fn();
    await authenticate(req, {}, next);
    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(401);
    expect(err.code).toBe('UNAUTHORIZED');
  });

  it('accepts test stub tokens outside production and attaches normalized req.user', async () => {
    const id = new mongoose.Types.ObjectId();
    const upsertSpy = vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue({
      _id: id,
      firebaseUid: 'stub-1',
      name: 'Alice Smith',
      email: 'alice@example.com',
      course: '',
      semester: '',
      timezone: 'Asia/Kolkata',
      attendanceThreshold: 75,
      ragDocVersion: 1,
      __v: 0,
    });

    const req = { headers: { authorization: 'Bearer test:stub-1:Alice@example.com:Alice Smith' } };
    const next = vi.fn();
    await authenticate(req, {}, next);

    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(req.user).toEqual({
      id: String(id),
      firebaseUid: 'stub-1',
      name: 'Alice Smith',
      email: 'alice@example.com',
      course: '',
      semester: '',
      timezone: 'Asia/Kolkata',
      attendanceThreshold: 75,
      ragDocVersion: 1,
      useGeneralFallback: true,
      role: 'student',
      isBlocked: false,
      dailyAiLimit: null,
    });
  });

  it('never puts role in both $setOnInsert and $set when promoting verified ADMIN_EMAILS user (Mongo code 40 regression)', async () => {
    const prevAdmins = env.adminEmails;
    env.adminEmails = ['admin@example.com'];
    try {
      const id = new mongoose.Types.ObjectId();
      const upsertSpy = vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue({
        _id: id,
        firebaseUid: 'admin-uid-1',
        name: 'Admin User',
        email: 'admin@example.com',
        role: 'admin',
        isBlocked: false,
        dailyAiLimit: null,
        course: '',
        semester: '',
        timezone: 'Asia/Kolkata',
        attendanceThreshold: 75,
        ragDocVersion: 1,
        __v: 0,
      });

      const req = {
        headers: {
          authorization: 'Bearer test:admin-uid-1:admin@example.com:Admin User:verified',
        },
      };
      const next = vi.fn();
      await authenticate(req, {}, next);

      expect(upsertSpy).toHaveBeenCalledTimes(1);
      const updateDoc = upsertSpy.mock.calls[0][1];
      expect(updateDoc.$set?.role).toBe('admin');
      expect(updateDoc.$setOnInsert).not.toHaveProperty('role');
      expect(next).toHaveBeenCalledWith();
      expect(req.user.role).toBe('admin');
    } finally {
      env.adminEmails = prevAdmins;
    }
  });

  it('rejects test stub tokens when NODE_ENV is production even if stubsEnabled is forced true', async () => {
    env.NODE_ENV = 'production';
    env.stubsEnabled = true;
    process.env.NODE_ENV = 'production';

    const req = { headers: { authorization: 'Bearer test:stub-1:alice@example.com:Alice' } };
    const next = vi.fn();
    await authenticate(req, {}, next);

    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(401);
    expect(err.code).toBe('UNAUTHORIZED');
  });

  it('retries User.findOne on duplicate key race during upsert', async () => {
    const id = new mongoose.Types.ObjectId();
    vi.spyOn(User, 'findOneAndUpdate').mockRejectedValue(
      Object.assign(new Error('dup'), { code: 11000 }),
    );
    const findOneSpy = vi.spyOn(User, 'findOne').mockResolvedValue({
      _id: id,
      firebaseUid: 'race-uid',
      name: 'Race User',
      email: 'race@example.com',
      course: '',
      semester: '',
      timezone: 'Asia/Kolkata',
      attendanceThreshold: 75,
      ragDocVersion: 1,
      useGeneralFallback: true,
    });

    const req = { headers: { authorization: 'Bearer test:race-uid:race@example.com:Race User' } };
    const next = vi.fn();
    await authenticate(req, {}, next);

    expect(findOneSpy).toHaveBeenCalledWith({ firebaseUid: 'race-uid' });
    expect(next).toHaveBeenCalledWith();
    expect(req.user.id).toBe(String(id));
  });

  it('atomically links existing account on email 11000 duplicate key when email_verified is true', async () => {
    env.FIREBASE_PROJECT_ID = 'demo-project';
    env.FIREBASE_CLIENT_EMAIL = 'svc@demo-project.iam.gserviceaccount.com';
    env.FIREBASE_PRIVATE_KEY = 'line1\\nline2';

    firebaseMocks.verifyIdToken.mockResolvedValue({
      uid: 'google-uid-new',
      email: 'verified@example.com',
      name: 'Verified Student',
      email_verified: true,
    });

    const id = new mongoose.Types.ObjectId();
    const linkedDoc = {
      _id: id,
      firebaseUid: 'google-uid-new',
      email: 'verified@example.com',
      name: 'Verified Student',
      course: 'B.Tech',
      semester: '4',
      timezone: 'Asia/Kolkata',
      attendanceThreshold: 75,
      ragDocVersion: 1,
    };

    const dupEmailErr = Object.assign(new Error('E11000 duplicate key error index: email_1'), {
      code: 11000,
      keyPattern: { email: 1 },
      keyValue: { email: 'verified@example.com' },
    });

    const updateSpy = vi
      .spyOn(User, 'findOneAndUpdate')
      .mockRejectedValueOnce(dupEmailErr)
      .mockResolvedValueOnce(linkedDoc);
    vi.spyOn(User, 'findOne').mockResolvedValue(null);

    const req = { headers: { authorization: 'Bearer google.verified.jwt' } };
    const next = vi.fn();
    await authenticate(req, {}, next);

    expect(updateSpy).toHaveBeenNthCalledWith(
      2,
      { email: 'verified@example.com' },
      { $set: { firebaseUid: 'google-uid-new' } },
      { returnDocument: 'after' },
    );
    expect(next).toHaveBeenCalledWith();
    expect(req.user.id).toBe(String(id));
    expect(req.user.firebaseUid).toBe('google-uid-new');
    expect(req.user.course).toBe('B.Tech');
  });

  it('rejects email 11000 duplicate key with 409 CONFLICT when email_verified is false', async () => {
    env.FIREBASE_PROJECT_ID = 'demo-project';
    env.FIREBASE_CLIENT_EMAIL = 'svc@demo-project.iam.gserviceaccount.com';
    env.FIREBASE_PRIVATE_KEY = 'line1\\nline2';

    firebaseMocks.verifyIdToken.mockResolvedValue({
      uid: 'unverified-uid',
      email: 'victim@example.com',
      name: 'Unverified',
      email_verified: false,
    });

    const dupEmailErr = Object.assign(
      new Error('E11000 duplicate key error collection: campusos.users index: email_1 dup key'),
      { code: 11000 },
    );

    const updateSpy = vi.spyOn(User, 'findOneAndUpdate').mockRejectedValueOnce(dupEmailErr);
    vi.spyOn(User, 'findOne').mockResolvedValue(null);

    const req = { headers: { authorization: 'Bearer unverified.jwt' } };
    const next = vi.fn();
    await authenticate(req, {}, next);

    expect(updateSpy).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(409);
    expect(err.code).toBe('CONFLICT');
    expect(err.message).toMatch(/already exists/i);
    expect(err.message).toMatch(/verify your email/i);
  });

  it('rejects email 11000 duplicate key when email_verified claim is missing', async () => {
    env.FIREBASE_PROJECT_ID = 'demo-project';
    env.FIREBASE_CLIENT_EMAIL = 'svc@demo-project.iam.gserviceaccount.com';
    env.FIREBASE_PRIVATE_KEY = 'line1\\nline2';

    firebaseMocks.verifyIdToken.mockResolvedValue({
      uid: 'no-claim-uid',
      email: 'victim2@example.com',
      name: 'No Claim',
    });

    const dupEmailErr = Object.assign(new Error('E11000 dup email'), {
      code: 11000,
      keyPattern: { email: 1 },
    });

    const updateSpy = vi.spyOn(User, 'findOneAndUpdate').mockRejectedValueOnce(dupEmailErr);
    vi.spyOn(User, 'findOne').mockResolvedValue(null);

    const req = { headers: { authorization: 'Bearer noclaim.jwt' } };
    const next = vi.fn();
    await authenticate(req, {}, next);

    expect(updateSpy).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err.statusCode).toBe(409);
    expect(err.code).toBe('CONFLICT');
  });

  it('lazy-inits Firebase Admin from individual env vars and normalizes escaped newlines', async () => {
    env.FIREBASE_PROJECT_ID = 'demo-project';
    env.FIREBASE_CLIENT_EMAIL = 'svc@demo-project.iam.gserviceaccount.com';
    env.FIREBASE_PRIVATE_KEY = 'line1\\nline2\\nline3';

    firebaseMocks.verifyIdToken.mockResolvedValue({
      uid: 'fb-real-1',
      email: 'Real@Example.com',
      name: 'Real Student',
    });

    const id = new mongoose.Types.ObjectId();
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue({
      _id: id,
      firebaseUid: 'fb-real-1',
      email: 'real@example.com',
      name: 'Real Student',
      course: '',
      semester: '',
      timezone: 'Asia/Kolkata',
      attendanceThreshold: 75,
      ragDocVersion: 1,
      useGeneralFallback: true,
    });

    const req = { headers: { authorization: 'Bearer real.jwt.token' } };
    const next = vi.fn();
    await authenticate(req, {}, next);

    expect(firebaseMocks.cert).toHaveBeenCalledWith({
      projectId: 'demo-project',
      clientEmail: 'svc@demo-project.iam.gserviceaccount.com',
      privateKey: 'line1\nline2\nline3',
    });
    expect(firebaseMocks.initializeApp).toHaveBeenCalledTimes(1);
    expect(firebaseMocks.verifyIdToken).toHaveBeenCalledWith('real.jwt.token');
    expect(next).toHaveBeenCalledWith();
    expect(req.user.firebaseUid).toBe('fb-real-1');
  });

  it('lazy-inits Firebase Admin from FIREBASE_SERVICE_ACCOUNT_JSON and handles expired tokens', async () => {
    env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      project_id: 'json-project',
      client_email: 'svc@json-project.iam.gserviceaccount.com',
      private_key: 'a\\nb',
    });

    firebaseMocks.verifyIdToken.mockRejectedValue(
      Object.assign(new Error('expired'), { code: 'auth/id-token-expired' }),
    );

    const req = { headers: { authorization: 'Bearer expired.jwt.token' } };
    const next = vi.fn();
    await authenticate(req, {}, next);

    expect(firebaseMocks.cert).toHaveBeenCalledWith({
      project_id: 'json-project',
      client_email: 'svc@json-project.iam.gserviceaccount.com',
      private_key: 'a\nb',
    });
    const err = next.mock.calls[0][0];
    expect(err.statusCode).toBe(401);
    expect(err.message).toMatch(/expired/i);
  });

  it('fails closed with 401 when Firebase credentials are absent for a non-stub token', async () => {
    env.FIREBASE_SERVICE_ACCOUNT_JSON = '';
    env.FIREBASE_PROJECT_ID = '';
    env.FIREBASE_CLIENT_EMAIL = '';
    env.FIREBASE_PRIVATE_KEY = '';

    const req = { headers: { authorization: 'Bearer some.real.jwt' } };
    const next = vi.fn();
    await authenticate(req, {}, next);

    const err = next.mock.calls[0][0];
    expect(err.statusCode).toBe(401);
    expect(err.code).toBe('UNAUTHORIZED');
  });
});

describe('ownership middleware', () => {
  const userA = new mongoose.Types.ObjectId();
  const userB = new mongoose.Types.ObjectId();

  it('withUserScope enforces req.user.id and overrides caller-provided userId', () => {
    const scoped = withUserScope(
      { user: { id: String(userA) } },
      { status: 'pending', userId: String(userB) },
    );
    expect(scoped).toEqual({ status: 'pending', userId: String(userA) });

    expect(() => withUserScope({}, {})).toThrow(/Authentication required/);
  });

  it('assertOwnership returns resource on match and 404 by default on mismatch', () => {
    const resource = { _id: new mongoose.Types.ObjectId(), userId: userA };
    expect(assertOwnership(resource, String(userA))).toBe(resource);
    expect(assertOwnership({ userId: { _id: userA } }, userA)).toBeTruthy();

    try {
      assertOwnership(null, userA, { resourceName: 'Subject' });
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err.statusCode).toBe(404);
      expect(err.code).toBe('NOT_FOUND');
    }

    try {
      assertOwnership(resource, userB, { resourceName: 'Subject' });
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err.statusCode).toBe(404);
      expect(err.code).toBe('NOT_FOUND');
    }

    try {
      assertOwnership(resource, userB, { resourceName: 'Subject', forbidOnMismatch: true });
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err.statusCode).toBe(403);
      expect(err.code).toBe('FORBIDDEN');
    }
  });

  it('requireOwnedResource validates ObjectId, scopes query, and attaches doc', async () => {
    const docId = new mongoose.Types.ObjectId();
    const doc = { _id: docId, userId: userA, title: 'Notes' };
    const Model = {
      modelName: 'Document',
      findOne: vi.fn().mockResolvedValue(doc),
    };

    const mw = requireOwnedResource(Model, 'id', { attachAs: 'document' });

    // Invalid ID -> 400
    const badNext = vi.fn();
    await mw({ user: { id: String(userA) }, params: { id: 'not-an-id' } }, {}, badNext);
    expect(badNext.mock.calls[0][0].statusCode).toBe(400);

    // Owned doc -> attached
    const okReq = { user: { id: String(userA) }, params: { id: String(docId) } };
    const okNext = vi.fn();
    await mw(okReq, {}, okNext);
    expect(Model.findOne).toHaveBeenCalledWith({ _id: String(docId), userId: String(userA) });
    expect(okReq.document).toBe(doc);
    expect(okNext).toHaveBeenCalledWith();

    // Missing or cross-tenant -> 404
    Model.findOne.mockResolvedValue(null);
    const missingNext = vi.fn();
    await mw({ user: { id: String(userB) }, params: { id: String(docId) } }, {}, missingNext);
    expect(missingNext.mock.calls[0][0].statusCode).toBe(404);
  });
});

describe('security helpers', () => {
  it('checks CORS origin allowlist cleanly', () => {
    const allowed = ['http://localhost:5173', 'https://app.campusos.dev'];
    expect(isOriginAllowed(undefined, allowed)).toBe(true);
    expect(isOriginAllowed('http://localhost:5173', allowed)).toBe(true);
    expect(isOriginAllowed('https://evil.example.com', allowed)).toBe(false);
    expect(isOriginAllowed('https://app.campusos.dev', [])).toBe(false);
  });

  it('configures CORS callback to reject unauthorized origins with 403 CorsError', () => {
    const opts = buildCorsOptions(['http://localhost:5173']);
    expect(opts.credentials).toBe(true);

    const allowedCb = vi.fn();
    opts.origin('http://localhost:5173', allowedCb);
    expect(allowedCb).toHaveBeenCalledWith(null, true);

    const deniedCb = vi.fn();
    opts.origin('https://evil.example.com', deniedCb);
    const err = deniedCb.mock.calls[0][0];
    expect(err.statusCode).toBe(403);
    expect(err.name).toBe('CorsError');
  });

  it('builds strict API-safe helmet options', () => {
    const devOpts = buildHelmetOptions({ isProd: false });
    expect(devOpts.contentSecurityPolicy.directives.defaultSrc).toEqual(["'none'"]);
    expect(devOpts.hsts).toBe(false);

    const prodOpts = buildHelmetOptions({ isProd: true });
    expect(prodOpts.hsts).toMatchObject({
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    });
  });
});

describe('errorHandler', () => {
  const req = { id: 'req-test-123' };

  it('maps AppError cleanly', () => {
    const res = createMockRes();
    errorHandler(
      new AppError(422, 'SCANNED_PDF_ERROR', 'No text', [{ page: 1 }]),
      req,
      res,
      vi.fn(),
    );
    expect(res.statusCode).toBe(422);
    expect(res.body).toEqual({
      error: {
        code: 'SCANNED_PDF_ERROR',
        message: 'No text',
        details: [{ page: 1 }],
        requestId: 'req-test-123',
      },
    });
  });

  it('maps CastError and ValidationError to 400 VALIDATION_ERROR', () => {
    const castRes = createMockRes();
    const castErr = Object.assign(new Error('Cast failed'), {
      name: 'CastError',
      path: 'subjectId',
    });
    errorHandler(castErr, req, castRes, vi.fn());
    expect(castRes.statusCode).toBe(400);
    expect(castRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(castRes.body.error.details).toEqual([
      { path: 'subjectId', message: 'Invalid value format' },
    ]);

    const valRes = createMockRes();
    const valErr = Object.assign(new Error('Validation failed'), {
      name: 'ValidationError',
      errors: {
        name: { path: 'name', message: 'Path `name` is required.' },
      },
    });
    errorHandler(valErr, req, valRes, vi.fn());
    expect(valRes.statusCode).toBe(400);
    expect(valRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(valRes.body.error.details[0].path).toBe('name');
  });

  it('maps Mongo duplicate key 11000 to 409 CONFLICT without leaking values', () => {
    const res = createMockRes();
    const dupErr = Object.assign(new Error('E11000 duplicate key'), {
      code: 11000,
      keyPattern: { email: 1 },
      keyValue: { email: 'secret@example.com' },
    });
    errorHandler(dupErr, req, res, vi.fn());
    expect(res.statusCode).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(JSON.stringify(res.body)).not.toContain('secret@example.com');
  });

  it('maps MulterError to 413 for size limit and 400 otherwise', () => {
    const bigRes = createMockRes();
    errorHandler(new multer.MulterError('LIMIT_FILE_SIZE'), req, bigRes, vi.fn());
    expect(bigRes.statusCode).toBe(413);
    expect(bigRes.body.error.code).toBe('PAYLOAD_TOO_LARGE');

    const badRes = createMockRes();
    errorHandler(new multer.MulterError('LIMIT_UNEXPECTED_FILE', 'wrong'), req, badRes, vi.fn());
    expect(badRes.statusCode).toBe(400);
    expect(badRes.body.error.code).toBe('INVALID_FILE');
  });

  it('maps JSON SyntaxError to 400 and CORS errors to 403', () => {
    const synRes = createMockRes();
    const synErr = new SyntaxError('Unexpected token');
    synErr.status = 400;
    synErr.body = '{bad}';
    errorHandler(synErr, req, synRes, vi.fn());
    expect(synRes.statusCode).toBe(400);
    expect(synRes.body.error.code).toBe('BAD_REQUEST');

    const corsRes = createMockRes();
    errorHandler(new Error('Not allowed by CORS'), req, corsRes, vi.fn());
    expect(corsRes.statusCode).toBe(403);
    expect(corsRes.body.error.code).toBe('FORBIDDEN');
  });

  it('maps unknown errors to 500 without leaking message or stack trace', () => {
    const res = createMockRes();
    errorHandler(new Error('super secret db password leaked'), req, res, vi.fn());
    expect(res.statusCode).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toContain('password');
    expect(res.body.error.stack).toBeUndefined();
  });
});
