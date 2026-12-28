import mongoose from 'mongoose';

const scopeSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['all', 'subject', 'document'],
      default: 'all',
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      default: undefined,
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: undefined,
    },
  },
  { _id: false },
);

const citationSchema = new mongoose.Schema(
  {
    documentId: { type: String, required: true },
    documentName: { type: String, required: true },
    page: { type: Number, required: true, min: 1 },
    chunkIndex: { type: Number, required: true, min: 0 },
    score: { type: Number, required: true, min: 0, max: 1 },
    excerpt: { type: String, required: true },
  },
  { _id: false },
);

const messageSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    chatId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Chat',
      required: true,
      index: true,
    },
    scope: {
      type: scopeSchema,
      default: () => ({ type: 'all' }),
    },
    question: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    answer: {
      type: String,
      required: true,
    },
    answerSource: {
      type: String,
      enum: ['notes', 'general', 'mixed'],
      default: 'notes',
    },
    notesAnswer: {
      type: String,
      default: null,
    },
    generalAnswer: {
      type: String,
      default: null,
    },
    citations: {
      type: [citationSchema],
      default: [],
    },
    insufficientContext: {
      type: Boolean,
      default: false,
    },
    cached: {
      type: Boolean,
      default: false,
    },
    model: {
      type: String,
      default: '',
    },
  },
  {
    collection: 'messages',
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        if (ret.userId) ret.userId = String(ret.userId);
        if (ret.chatId) ret.chatId = String(ret.chatId);
        if (ret.scope?.subjectId) ret.scope.subjectId = String(ret.scope.subjectId);
        if (ret.scope?.documentId) ret.scope.documentId = String(ret.scope.documentId);
        return ret;
      },
    },
  },
);

messageSchema.index({ userId: 1, chatId: 1, createdAt: 1 });

export const Message = mongoose.models.Message || mongoose.model('Message', messageSchema);
export default Message;
