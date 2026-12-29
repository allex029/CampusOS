import mongoose from 'mongoose';
import { isValidTimeZone } from '../validators/auth.validator.js';

function transformUserDoc(_doc, ret) {
  ret.id = ret._id ? String(ret._id) : ret.id;
  delete ret._id;
  delete ret.__v;
  return ret;
}

const userSchema = new mongoose.Schema(
  {
    firebaseUid: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      unique: true,
    },
    course: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    semester: {
      type: String,
      default: '',
      trim: true,
      maxlength: 40,
    },
    timezone: {
      type: String,
      default: 'Asia/Kolkata',
      trim: true,
      validate: {
        validator: isValidTimeZone,
        message: 'Invalid IANA timezone identifier',
      },
    },
    attendanceThreshold: {
      type: Number,
      default: 75,
      min: 1,
      max: 100,
    },
    ragDocVersion: {
      type: Number,
      default: 1,
      min: 1,
    },
    useGeneralFallback: {
      type: Boolean,
      default: true,
    },
    role: {
      type: String,
      enum: ['student', 'admin'],
      default: 'student',
      index: true,
    },
    isBlocked: {
      type: Boolean,
      default: false,
      index: true,
    },
    blockedReason: {
      type: String,
      default: '',
      trim: true,
      maxlength: 300,
    },
    blockedAt: {
      type: Date,
      default: null,
    },
    dailyAiLimit: {
      type: Number,
      default: null,
      min: 0,
      max: 10000,
    },
    lastActiveAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'users',
    timestamps: true,
    toJSON: { virtuals: false, transform: transformUserDoc },
    toObject: { virtuals: false, transform: transformUserDoc },
  },
);

export function normalizeUser(doc) {
  if (!doc) return null;
  const raw = typeof doc.toJSON === 'function' ? doc.toJSON() : doc;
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
    blockedReason: raw.blockedReason ?? '',
    blockedAt: raw.blockedAt ?? null,
    dailyAiLimit: raw.dailyAiLimit ?? null,
    lastActiveAt: raw.lastActiveAt ?? null,
    ...(raw.createdAt !== undefined ? { createdAt: raw.createdAt } : {}),
    ...(raw.updatedAt !== undefined ? { updatedAt: raw.updatedAt } : {}),
  };
}

export const User = mongoose.models.User || mongoose.model('User', userSchema);
export default User;
