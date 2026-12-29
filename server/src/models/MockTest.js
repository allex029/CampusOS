import mongoose from 'mongoose';

const mockQuestionSchema = new mongoose.Schema(
  {
    question: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600,
    },
    options: {
      type: [String],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length === 4,
        message: 'Each mock test question must contain exactly 4 options',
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
      maxlength: 1000,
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

const mockTestSchema = new mongoose.Schema(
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
      default: null,
      index: true,
    },
    documentName: {
      type: String,
      default: '',
      trim: true,
      maxlength: 255,
    },
    mcqSetId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'McqSet',
      default: null,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    durationMinutes: {
      type: Number,
      required: true,
      min: 5,
      max: 180,
      validate: {
        validator: Number.isInteger,
        message: 'durationMinutes must be an integer',
      },
    },
    startedAt: {
      type: Date,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    autoSubmitted: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['in_progress', 'submitted'],
      default: 'in_progress',
      index: true,
    },
    questions: {
      type: [mockQuestionSchema],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'Mock test must contain at least 1 question',
      },
    },
    answers: {
      type: [Number],
      default: [],
    },
    score: {
      type: Number,
      default: null,
      min: 0,
    },
    total: {
      type: Number,
      required: true,
      min: 1,
    },
    percentage: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
    },
    model: {
      type: String,
      default: '',
    },
  },
  {
    collection: 'mock_tests',
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        if (ret.userId) ret.userId = String(ret.userId);
        if (ret.documentId) ret.documentId = String(ret.documentId);
        if (ret.mcqSetId) ret.mcqSetId = String(ret.mcqSetId);
        return ret;
      },
    },
  },
);

mockTestSchema.index({ userId: 1, createdAt: -1 });
mockTestSchema.index({ userId: 1, status: 1, expiresAt: 1 });

export const MockTest = mongoose.models.MockTest || mongoose.model('MockTest', mockTestSchema);
export default MockTest;
