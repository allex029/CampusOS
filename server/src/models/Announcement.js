import mongoose from 'mongoose';

function transformAnnouncement(_doc, ret) {
  ret.id = ret._id ? String(ret._id) : ret.id;
  delete ret._id;
  delete ret.__v;
  if (ret.authorId) ret.authorId = String(ret.authorId);
  return ret;
}

const announcementSchema = new mongoose.Schema(
  {
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    authorEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    sentCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    collection: 'announcements',
    timestamps: true,
    toJSON: { virtuals: false, transform: transformAnnouncement },
    toObject: { virtuals: false, transform: transformAnnouncement },
  },
);

announcementSchema.index({ createdAt: -1 });

export const Announcement =
  mongoose.models.Announcement || mongoose.model('Announcement', announcementSchema);

export default Announcement;
