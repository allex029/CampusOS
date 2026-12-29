import mongoose from 'mongoose';

function transformAuditLog(_doc, ret) {
  ret.id = ret._id ? String(ret._id) : ret.id;
  delete ret._id;
  delete ret.__v;
  if (ret.actorId) ret.actorId = String(ret.actorId);
  return ret;
}

const auditLogSchema = new mongoose.Schema(
  {
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    actorEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      index: true,
    },
    targetType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
      index: true,
    },
    targetId: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
  },
  {
    collection: 'audit_logs',
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: { virtuals: false, transform: transformAuditLog },
    toObject: { virtuals: false, transform: transformAuditLog },
  },
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

export const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);

export async function recordAuditLog({
  actor,
  action,
  targetType,
  targetId = '',
  metadata = {},
}) {
  return AuditLog.create({
    actorId: actor.id ?? actor._id,
    actorEmail: String(actor.email || '').trim().toLowerCase(),
    action,
    targetType,
    targetId: targetId ? String(targetId) : '',
    metadata,
  });
}

export default AuditLog;
