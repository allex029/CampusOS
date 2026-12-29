import mongoose from 'mongoose';

const paperOccurrenceSchema = new mongoose.Schema(
  {
    paperId: { type: String, required: true },
    paperName: { type: String, required: true, trim: true, maxlength: 255 },
    page: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const repeatedQuestionSchema = new mongoose.Schema(
  {
    question: { type: String, required: true, trim: true, maxlength: 800 },
    occurrences: { type: [paperOccurrenceSchema], default: [] },
  },
  { _id: false },
);

const importantTopicSchema = new mongoose.Schema(
  {
    topic: { type: String, required: true, trim: true, maxlength: 200 },
    frequency: { type: Number, required: true, min: 1, default: 1 },
    papers: { type: [paperOccurrenceSchema], default: [] },
  },
  { _id: false },
);

const pastPaperSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      default: null,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    year: {
      type: Number,
      default: null,
      min: 1900,
      max: 2100,
    },
    examType: {
      type: String,
      default: '',
      trim: true,
      maxlength: 80,
    },
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    sizeBytes: {
      type: Number,
      default: 0,
      min: 0,
    },
    pageCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['ready', 'failed'],
      default: 'ready',
    },
    error: {
      type: String,
      default: null,
    },
    analysis: {
      type: new mongoose.Schema(
        {
          repeatedQuestions: { type: [repeatedQuestionSchema], default: [] },
          importantTopics: { type: [importantTopicSchema], default: [] },
          analyzedAt: { type: Date, default: null },
          model: { type: String, default: '' },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  {
    collection: 'past_papers',
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        if (ret.userId) ret.userId = String(ret.userId);
        if (ret.subjectId) ret.subjectId = String(ret.subjectId);
        if (ret.fileId) ret.fileId = String(ret.fileId);
        return ret;
      },
    },
  },
);

pastPaperSchema.index({ userId: 1, createdAt: -1 });
pastPaperSchema.index({ userId: 1, subjectId: 1 });

export const PastPaper = mongoose.models.PastPaper || mongoose.model('PastPaper', pastPaperSchema);
export default PastPaper;
