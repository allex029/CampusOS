import { Router } from 'express';
import { enforceDailyAiQuota } from '../middleware/aiQuota.js';
import { authenticate } from '../middleware/auth.js';
import { chatRateLimiter } from '../middleware/rateLimit.js';
import { validate, validateObjectIdParam } from '../middleware/validate.js';
import {
  generateSummaryBodySchema,
  listSummariesQuerySchema,
  listSummaryJobsQuerySchema,
} from '../validators/summary.validator.js';
import {
  cancelSummaryJobHandler,
  deleteSummary,
  generateDocumentSummary,
  getSummary,
  getSummaryJobStatus,
  listSummaries,
  listSummaryJobs,
  retrySummaryJobHandler,
} from '../controllers/summary.controller.js';

const router = Router();

function ensureAuthenticated(req, res, next) {
  if (req.user) return next();
  return authenticate(req, res, next);
}

router.post(
  '/summaries/generate',
  ensureAuthenticated,
  chatRateLimiter,
  enforceDailyAiQuota,
  validate({ body: generateSummaryBodySchema }),
  generateDocumentSummary,
);

// Job status/control routes MUST be registered before /summaries/:id
router.get(
  '/summaries/jobs',
  ensureAuthenticated,
  validate({ query: listSummaryJobsQuerySchema }),
  listSummaryJobs,
);
router.get(
  '/summaries/jobs/:jobId',
  ensureAuthenticated,
  validateObjectIdParam('jobId'),
  getSummaryJobStatus,
);
router.post(
  '/summaries/jobs/:jobId/cancel',
  ensureAuthenticated,
  validateObjectIdParam('jobId'),
  cancelSummaryJobHandler,
);
router.post(
  '/summaries/jobs/:jobId/retry',
  ensureAuthenticated,
  enforceDailyAiQuota,
  validateObjectIdParam('jobId'),
  retrySummaryJobHandler,
);

router.get(
  '/summaries',
  ensureAuthenticated,
  validate({ query: listSummariesQuerySchema }),
  listSummaries,
);
router.get(
  '/summaries/:id',
  ensureAuthenticated,
  validateObjectIdParam('id'),
  getSummary,
);
router.delete(
  '/summaries/:id',
  ensureAuthenticated,
  validateObjectIdParam('id'),
  deleteSummary,
);

export default router;
