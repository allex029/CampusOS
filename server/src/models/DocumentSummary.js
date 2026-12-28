import mongoose from 'mongoose';

const documentSummarySchema = new mongoose.Schema(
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
    scope: {
      type: String,
      enum: ['whole', 'range'],
      required: true,
      default: 'whole',
    },
    startPage: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'startPage must be an integer',
      },
    },
    endPage: {
      type: Number,
      required: true,
      min: 1,
      validate: [
        {
          validator: Number.isInteger,
          message: 'endPage must be an integer',
        },
        {
          validator(value) {
            return typeof this.startPage !== 'number' || value >= this.startPage;
          },
          message: 'endPage must be greater than or equal to startPage',
        },
      ],
    },
    summary: {
      type: String,
      required: true,
      trim: true,
    },
    keyPoints: {
      type: [String],
      default: [],
    },
    chunkCount: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'chunkCount must be an integer',
      },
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
    totalDocPages: {
      type: Number,
      default: 0,
      min: 0,
    },
    pagesCovered: {
      type: String,
      default: '',
    },
    textlessPages: {
      type: [Number],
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
    promptVersion: {
      type: String,
      default: 'v2',
    },
    docVersion: {
      type: String,
      default: '',
    },
  },
  {
    collection: 'document_summaries',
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

documentSummarySchema.index({ userId: 1, documentId: 1, createdAt: -1 });

export const DocumentSummary =
  mongoose.models.DocumentSummary ||
  mongoose.model('DocumentSummary', documentSummarySchema);

export default DocumentSummary;
