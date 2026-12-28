import mongoose from 'mongoose';

const batchProgressSchema = new mongoose.Schema(
  {
    index: { type: Number, required: true, min: 0 },
    startPage: { type: Number, required: true, min: 1 },
    endPage: { type: Number, required: true, min: 1 },
    estimatedTokens: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['pending', 'done'],
      default: 'pending',
    },
    partialSummary: { type: String, default: '' },
    tokensUsed: { type: Number, default: 0, min: 0 },
    finishedAt: { type: Date, default: null },
  },
  { _id: false },
);

const reduceNodeSchema = new mongoose.Schema(
  {
    index: { type: Number, required: true, min: 0 },
    startPage: { type: Number, required: true, min: 1 },
    endPage: { type: Number, required: true, min: 1 },
    summary: { type: String, default: '' },
    done: { type: Boolean, default: false },
  },
  { _id: false },
);

const summaryJobSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    documentName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    docVersion: {
      type: String,
      default: '',
    },
    scope: {
      type: String,
      enum: ['whole', 'range'],
      default: 'whole',
    },
    startPage: {
      type: Number,
      required: true,
      min: 1,
    },
    endPage: {
      type: Number,
      required: true,
      min: 1,
    },
    totalDocPages: {
      type: Number,
      default: 0,
      min: 0,
    },
    pagesWithText: {
      type: [Number],
      default: [],
    },
    textlessPages: {
      type: [Number],
      default: [],
    },
    pagesCovered: {
      type: String,
      default: '',
    },
    provider: {
      type: String,
      enum: ['nvidia', 'groq'],
      default: 'nvidia',
    },
    model: {
      type: String,
      required: true,
      default: '',
    },
    resumeAttempt: {
      type: Number,
      default: 0,
      min: 0,
    },
    promptVersion: {
      type: String,
      default: 'v2',
    },
    status: {
      type: String,
      enum: ['queued', 'processing', 'paused', 'completed', 'failed', 'cancelled'],
      default: 'queued',
      index: true,
    },
    phase: {
      type: String,
      enum: ['batching', 'mapping', 'reducing', 'done'],
      default: 'batching',
    },
    totalBatches: {
      type: Number,
      default: 0,
      min: 0,
    },
    completedBatches: {
      type: Number,
      default: 0,
      min: 0,
    },
    batches: {
      type: [batchProgressSchema],
      default: [],
    },
    reduceLevel: {
      type: Number,
      default: 0,
      min: 0,
    },
    reduceNodes: {
      type: [reduceNodeSchema],
      default: [],
    },
    callCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    tokensUsed: {
      type: Number,
      default: 0,
      min: 0,
    },
    estimatedRemainingSeconds: {
      type: Number,
      default: 0,
      min: 0,
    },
    resumeAt: {
      type: Date,
      default: null,
    },
    error: {
      type: String,
      default: null,
    },
    summaryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DocumentSummary',
      default: null,
    },
    cacheKey: {
      type: String,
      default: '',
    },
    cacheHit: {
      type: Boolean,
      default: false,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'summary_jobs',
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        const id = String(ret._id);
        ret.id = id;
        ret.jobId = id;
        delete ret._id;
        delete ret.__v;
        if (ret.userId) ret.userId = String(ret.userId);
        if (ret.documentId) ret.documentId = String(ret.documentId);
        if (ret.summaryId) ret.summaryId = String(ret.summaryId);
        // Hide internal partial payload arrays from list/status payloads unless needed
        delete ret.batches;
        delete ret.reduceNodes;
        return ret;
      },
    },
  },
);

summaryJobSchema.index({ userId: 1, documentId: 1, createdAt: -1 });
summaryJobSchema.index({ userId: 1, status: 1, updatedAt: -1 });
summaryJobSchema.index({ status: 1, resumeAt: 1 });
// Prevent duplicate active jobs for the same user, document, version, and page range
summaryJobSchema.index(
  { userId: 1, documentId: 1, docVersion: 1, startPage: 1, endPage: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['queued', 'processing', 'paused'] } },
    name: 'unique_active_summary_job',
  },
);

export const SummaryJob =
  mongoose.models.SummaryJob || mongoose.model('SummaryJob', summaryJobSchema);

export default SummaryJob;
