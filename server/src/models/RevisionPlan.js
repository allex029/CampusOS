import mongoose from 'mongoose';

export function normalizePlanUtcDate(value) {
  if (value == null) return value;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0));
}

export const REVISION_PLAN_SOURCES = ['weak_topic', 'exam', 'unfinished', 'manual'];

const revisionPlanItemSchema = new mongoose.Schema(
  {
    date: {
      type: Date,
      required: true,
      set: normalizePlanUtcDate,
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      default: null,
    },
    subjectName: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    topic: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    examId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Exam',
      default: null,
    },
    durationMinutes: {
      type: Number,
      required: true,
      min: 15,
      max: 600,
      validate: {
        validator: Number.isInteger,
        message: 'durationMinutes must be an integer between 15 and 600',
      },
    },
    source: {
      type: String,
      enum: REVISION_PLAN_SOURCES,
      default: 'manual',
    },
    studySessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudySession',
      default: null,
    },
  },
  { _id: false },
);

function transformItem(item) {
  const out = { ...item };
  if (out.subjectId != null) out.subjectId = String(out.subjectId);
  if (out.examId != null) out.examId = String(out.examId);
  if (out.studySessionId != null) out.studySessionId = String(out.studySessionId);
  return out;
}

const revisionPlanSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    dailyHours: {
      type: Number,
      required: true,
      min: 0.5,
      max: 16,
    },
    startDate: {
      type: Date,
      required: true,
      set: normalizePlanUtcDate,
    },
    endDate: {
      type: Date,
      required: true,
      set: normalizePlanUtcDate,
    },
    items: {
      type: [revisionPlanItemSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    collection: 'revision_plans',
    toJSON: {
      transform(_doc, ret) {
        if (ret._id != null) {
          ret.id = String(ret._id);
        }
        delete ret._id;
        delete ret.__v;
        if (ret.userId != null) ret.userId = String(ret.userId);
        if (Array.isArray(ret.items)) {
          ret.items = ret.items.map(transformItem);
        }
        return ret;
      },
    },
  },
);

revisionPlanSchema.index({ userId: 1, createdAt: -1 });

export const RevisionPlan =
  mongoose.models.RevisionPlan || mongoose.model('RevisionPlan', revisionPlanSchema);
export default RevisionPlan;
