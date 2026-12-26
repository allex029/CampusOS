import mongoose from 'mongoose';

const documentSchema = new mongoose.Schema(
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
      required: true,
      index: true,
    },
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'sizeBytes must be an integer',
      },
    },
    mimeType: {
      type: String,
      required: true,
      enum: ['application/pdf'],
      default: 'application/pdf',
    },
    pageCount: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'pageCount must be an integer',
      },
    },
    chunkCount: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'chunkCount must be an integer',
      },
    },
    status: {
      type: String,
      enum: ['queued', 'processing', 'ready', 'failed'],
      default: 'queued',
    },
    error: {
      type: String,
      default: null,
    },
    checksum: {
      type: String,
      required: true,
      match: /^[0-9a-f]{64}$/i,
    },
  },
  {
    collection: 'documents',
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

documentSchema.index({ userId: 1, subjectId: 1, createdAt: -1 });
documentSchema.index({ userId: 1, status: 1 });

export const Document = mongoose.models.Document || mongoose.model('Document', documentSchema);
export default Document;
