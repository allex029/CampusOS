import mongoose from 'mongoose';

const assignmentSchema = new mongoose.Schema(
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
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    description: {
      type: String,
      default: '',
      maxlength: 4000,
    },
    dueAt: {
      type: Date,
      required: true,
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high'],
      default: 'medium',
    },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'completed'],
      default: 'pending',
    },
  },
  {
    timestamps: true,
    collection: 'assignments',
    toJSON: {
      transform(_doc, ret) {
        if (ret._id != null) {
          ret.id = ret._id.toString();
        }
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

assignmentSchema.index({ userId: 1, status: 1, dueAt: 1 });
assignmentSchema.index({ userId: 1, subjectId: 1 });

export const Assignment =
  mongoose.models.Assignment || mongoose.model('Assignment', assignmentSchema);
export default Assignment;
