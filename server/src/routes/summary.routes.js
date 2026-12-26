import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { chatRateLimiter } from '../middleware/rateLimit.js';
import { validate, validateObjectIdParam } from '../middleware/validate.js';
import {
  generateSummaryBodySchema,
  listSummariesQuerySchema,
} from '../validators/summary.validator.js';
import {
  deleteSummary,
  generateDocumentSummary,
  getSummary,
  listSummaries,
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
  validate({ body: generateSummaryBodySchema }),
  generateDocumentSummary,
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
