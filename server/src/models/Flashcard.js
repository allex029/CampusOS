import mongoose from 'mongoose';

export const FLASHCARD_CONFIDENCE_VALUES = ['again', 'hard', 'good', 'easy'];

const flashcardSchema = new mongoose.Schema(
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
    front: {
      type: String,
      required: true,
      trim: true,
      maxlength: 400,
    },
    back: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1200,
    },
    page: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'page must be an integer',
      },
    },
    reviewCount: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'reviewCount must be an integer',
      },
    },
    lastConfidence: {
      type: String,
      enum: [...FLASHCARD_CONFIDENCE_VALUES, null],
      default: null,
    },
    lastReviewedAt: {
      type: Date,
      default: null,
    },
    nextReviewAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'flashcards',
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

flashcardSchema.index({ userId: 1, documentId: 1, createdAt: -1 });
flashcardSchema.index({ userId: 1, nextReviewAt: 1 });

export const Flashcard = mongoose.models.Flashcard || mongoose.model('Flashcard', flashcardSchema);
export default Flashcard;
