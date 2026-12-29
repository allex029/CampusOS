import mongoose from 'mongoose';

const mcqQuestionSchema = new mongoose.Schema(
  {
    question: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    options: {
      type: [String],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length === 4,
        message: 'Each MCQ question must contain exactly 4 options',
      },
    },
    correctIndex: {
      type: Number,
      required: true,
      min: 0,
      max: 3,
      validate: {
        validator: Number.isInteger,
        message: 'correctIndex must be an integer between 0 and 3',
      },
    },
    explanation: {
      type: String,
      default: '',
      trim: true,
      maxlength: 800,
    },
    page: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'page must be an integer >= 1',
      },
    },
    topic: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
  },
  { _id: false },
);

const mcqAttemptSchema = new mongoose.Schema(
  {
    answers: {
      type: [Number],
      required: true,
    },
    score: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'score must be a non-negative integer',
      },
    },
    total: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'total must be an integer >= 1',
      },
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false },
);

const mcqSetSchema = new mongoose.Schema(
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
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    questions: {
      type: [mcqQuestionSchema],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'MCQ set must contain at least 1 question',
      },
    },
    model: {
      type: String,
      default: '',
    },
    attempts: {
      type: [mcqAttemptSchema],
      default: [],
    },
  },
  {
    collection: 'mcq_sets',
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        if (ret.userId) ret.userId = String(ret.userId);
        if (ret.documentId) ret.documentId = String(ret.documentId);
        return ret;
      },
    },
  },
);

mcqSetSchema.index({ userId: 1, documentId: 1, createdAt: -1 });

export const McqSet = mongoose.models.McqSet || mongoose.model('McqSet', mcqSetSchema);
export default McqSet;
