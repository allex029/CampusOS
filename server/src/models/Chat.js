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

const chatSchema = new mongoose.Schema(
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
      maxlength: 120,
    },
    scope: {
      type: scopeSchema,
      default: () => ({ type: 'all' }),
    },
  },
  {
    collection: 'chats',
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        if (ret.userId) ret.userId = String(ret.userId);
        if (ret.scope?.subjectId) ret.scope.subjectId = String(ret.scope.subjectId);
        if (ret.scope?.documentId) ret.scope.documentId = String(ret.scope.documentId);
        return ret;
      },
    },
  },
);

chatSchema.index({ userId: 1, updatedAt: -1 });

export const Chat = mongoose.models.Chat || mongoose.model('Chat', chatSchema);
export default Chat;
