import mongoose from 'mongoose';

const examSchema = new mongoose.Schema(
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
      default: '',
      trim: true,
      maxlength: 160,
    },
    startsAt: {
      type: Date,
      required: true,
    },
    location: {
      type: String,
      default: '',
      trim: true,
      maxlength: 160,
    },
  },
  {
    timestamps: true,
    collection: 'exams',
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

examSchema.index({ userId: 1, startsAt: 1 });
examSchema.index({ userId: 1, subjectId: 1 });

export const Exam = mongoose.models.Exam || mongoose.model('Exam', examSchema);
export default Exam;
