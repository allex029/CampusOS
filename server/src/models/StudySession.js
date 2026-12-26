import mongoose from 'mongoose';

const studySessionSchema = new mongoose.Schema(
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
    examId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Exam',
      default: null,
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
    durationMinutes: {
      type: Number,
      required: true,
      min: 15,
      max: 600,
      validate: {
        validator: Number.isInteger,
        message: 'durationMinutes must be an integer between 15 and 600',
      },
    },
    status: {
      type: String,
      enum: ['planned', 'in_progress', 'completed', 'skipped'],
      default: 'planned',
    },
  },
  {
    timestamps: true,
    collection: 'study_sessions',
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

studySessionSchema.index({ userId: 1, startsAt: 1 });
studySessionSchema.index({ userId: 1, subjectId: 1 });

export const StudySession =
  mongoose.models.StudySession || mongoose.model('StudySession', studySessionSchema);
export default StudySession;
