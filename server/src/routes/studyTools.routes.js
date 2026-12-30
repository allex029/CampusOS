import { Router } from 'express';
import {
  analyzePastPapersHandler,
  createMockTestHandler,
  deletePastPaperHandler,
  exportCalendarIcsHandler,
  exportFlashcardsPdfHandler,
  exportSummaryPdfHandler,
  getMockTestHandler,
  listMockTestsHandler,
  listPastPapersHandler,
  saveMockTestAnswersHandler,
  submitMockTestHandler,
  uploadPastPaperHandler,
} from '../controllers/studyTools.controller.js';
import { enforceDailyAiQuota } from '../middleware/aiQuota.js';
import { chatRateLimiter, uploadRateLimiter } from '../middleware/rateLimit.js';
import { uploadPdfMiddleware } from '../middleware/upload.js';
import { validate, validateObjectIdParam } from '../middleware/validate.js';
import {
  analyzePastPapersBodySchema,
  createMockTestBodySchema,
  exportFlashcardsQuerySchema,
  listMockTestsQuerySchema,
  listPastPapersQuerySchema,
  saveMockAnswersBodySchema,
  submitMockTestBodySchema,
  uploadPastPaperBodySchema,
} from '../validators/studyTools.validator.js';

const router = Router();

// --- Past-Paper Analyzer ---
router.post(
  '/past-papers',
  uploadRateLimiter,
  uploadPdfMiddleware,
  validate({ body: uploadPastPaperBodySchema }),
  uploadPastPaperHandler,
);
router.get(
  '/past-papers',
  validate({ query: listPastPapersQuerySchema }),
  listPastPapersHandler,
);
router.post(
  '/past-papers/analyze',
  chatRateLimiter,
  enforceDailyAiQuota,
  validate({ body: analyzePastPapersBodySchema }),
  analyzePastPapersHandler,
);
router.delete(
  '/past-papers/:id',
  validateObjectIdParam('id'),
  deletePastPaperHandler,
);

function enforceDailyAiQuotaForPdfMockTest(req, res, next) {
  if (req.body?.mcqSetId) return next();
  return enforceDailyAiQuota(req, res, next);
}

// --- Mock Tests ---
router.post(
  '/mock-tests',
  chatRateLimiter,
  validate({ body: createMockTestBodySchema }),
  enforceDailyAiQuotaForPdfMockTest,
  createMockTestHandler,
);
router.get(
  '/mock-tests',
  validate({ query: listMockTestsQuerySchema }),
  listMockTestsHandler,
);
router.get(
  '/mock-tests/:id',
  validateObjectIdParam('id'),
  getMockTestHandler,
);
router.patch(
  '/mock-tests/:id/answers',
  validateObjectIdParam('id'),
  validate({ body: saveMockAnswersBodySchema }),
  saveMockTestAnswersHandler,
);
router.post(
  '/mock-tests/:id/submit',
  validateObjectIdParam('id'),
  validate({ body: submitMockTestBodySchema }),
  submitMockTestHandler,
);

// --- Exports (PDF & .ics) ---
router.get(
  '/exports/summaries/:id/pdf',
  validateObjectIdParam('id'),
  exportSummaryPdfHandler,
);
router.get(
  '/exports/flashcards/pdf',
  validate({ query: exportFlashcardsQuerySchema }),
  exportFlashcardsPdfHandler,
);
router.get('/exports/calendar.ics', exportCalendarIcsHandler);

export default router;
