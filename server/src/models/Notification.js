import mongoose from 'mongoose';

export const NOTIFICATION_TYPE_VALUES = [
  'assignment_due_24h',
  'assignment_due_2h',
  'exam_upcoming_24h',
  'exam_upcoming_2h',
  'study_session_soon',
  'document_ready',
  'document_failed',
  'summary_ready',
  'summary_failed',
  'announcement',
];

export const NOTIFICATION_SOURCE_TYPES = [
  'assignment',
  'exam',
  'study_session',
  'document',
  'announcement',
];

const transformDoc = (_doc, ret) => {
  ret.id = ret._id ? String(ret._id) : ret.id;
  delete ret._id;
  delete ret.__v;
  return ret;
};

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPE_VALUES,
      required: true,
    },
    sourceType: {
      type: String,
      enum: NOTIFICATION_SOURCE_TYPES,
      required: true,
    },
    sourceId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    scheduledFor: {
      type: Date,
      required: true,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'notifications',
    toJSON: { transform: transformDoc },
    toObject: { transform: transformDoc },
  },
);

notificationSchema.index(
  { userId: 1, type: 1, sourceId: 1, scheduledFor: 1 },
  { unique: true },
);
notificationSchema.index({ userId: 1, readAt: 1, scheduledFor: -1 });

export const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);

export default Notification;
