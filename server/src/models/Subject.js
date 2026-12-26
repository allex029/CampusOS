import mongoose from 'mongoose';

const subjectSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    code: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      maxlength: 24,
    },
    color: {
      type: String,
      default: '#6366f1',
      match: /^#[0-9a-fA-F]{6}$/,
    },
  },
  {
    timestamps: true,
    collection: 'subjects',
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

subjectSchema.index({ userId: 1, code: 1 }, { unique: true });

export const Subject = mongoose.models.Subject || mongoose.model('Subject', subjectSchema);
export default Subject;
