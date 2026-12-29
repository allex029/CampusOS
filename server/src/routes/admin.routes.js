import { Router } from 'express';
import {
  blockUser,
  cancelJob,
  createAnnouncement,
  deleteAnnouncement,
  getAiUsage,
  getOverview,
  getSystemHealth,
  listAnnouncements,
  listAuditLogs,
  listJobs,
  listUsers,
  retryJob,
  unblockUser,
  updateUserQuota,
} from '../controllers/admin.controller.js';
import { requireAdmin } from '../middleware/auth.js';
import { validate, validateObjectIdParam } from '../middleware/validate.js';
import {
  adminAuditLogsQuerySchema,
  adminJobsQuerySchema,
  adminListQuerySchema,
  adminUsersQuerySchema,
  blockUserSchema,
  createAnnouncementSchema,
  updateQuotaSchema,
} from '../validators/admin.validator.js';

const router = Router();

router.use('/admin', requireAdmin);

router.get('/admin/overview', getOverview);
router.get('/admin/ai-usage', getAiUsage);

router.get('/admin/jobs', validate({ query: adminJobsQuerySchema }), listJobs);
router.post('/admin/jobs/:id/retry', validateObjectIdParam('id'), retryJob);
router.post('/admin/jobs/:id/cancel', validateObjectIdParam('id'), cancelJob);

router.get('/admin/users', validate({ query: adminUsersQuerySchema }), listUsers);
router.patch(
  '/admin/users/:id/block',
  validateObjectIdParam('id'),
  validate({ body: blockUserSchema }),
  blockUser,
);
router.patch('/admin/users/:id/unblock', validateObjectIdParam('id'), unblockUser);
router.patch(
  '/admin/users/:id/quota',
  validateObjectIdParam('id'),
  validate({ body: updateQuotaSchema }),
  updateUserQuota,
);

router.get('/admin/health', getSystemHealth);

router.get(
  '/admin/announcements',
  validate({ query: adminListQuerySchema }),
  listAnnouncements,
);
router.post(
  '/admin/announcements',
  validate({ body: createAnnouncementSchema }),
  createAnnouncement,
);
router.delete(
  '/admin/announcements/:id',
  validateObjectIdParam('id'),
  deleteAnnouncement,
);

router.get(
  '/admin/audit-logs',
  validate({ query: adminAuditLogsQuerySchema }),
  listAuditLogs,
);

export default router;
