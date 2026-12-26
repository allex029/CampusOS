import mongoose from 'mongoose';

export function normalizeUtcMidnight(value) {
  if (value == null) return value;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0));
}

const attendanceRecordSchema = new mongoose.Schema(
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
    date: {
      type: Date,
      required: true,
      set: normalizeUtcMidnight,
    },
    sessionNumber: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'sessionNumber must be an integer',
      },
    },
    status: {
      type: String,
      required: true,
      enum: ['present', 'absent', 'excused'],
    },
  },
  {
    timestamps: true,
    collection: 'attendance_records',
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

attendanceRecordSchema.index(
  { userId: 1, subjectId: 1, date: 1, sessionNumber: 1 },
  { unique: true },
);

export const AttendanceRecord =
  mongoose.models.AttendanceRecord ||
  mongoose.model('AttendanceRecord', attendanceRecordSchema);
export default AttendanceRecord;
