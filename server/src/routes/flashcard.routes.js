import { Router } from 'express';
import { enforceDailyAiQuota } from '../middleware/aiQuota.js';
import { validate, validateObjectIdParam } from '../middleware/validate.js';
import { chatRateLimiter } from '../middleware/rateLimit.js';
import {
  generateFlashcardsBodySchema,
  listFlashcardsQuerySchema,
  reviewFlashcardBodySchema,
} from '../validators/flashcard.validator.js';
import {
  deleteFlashcard,
  generateFlashcards,
  listFlashcards,
  reviewFlashcard,
} from '../controllers/flashcard.controller.js';

const router = Router();

router.post(
  '/flashcards/generate',
  chatRateLimiter,
  enforceDailyAiQuota,
  validate({ body: generateFlashcardsBodySchema }),
  generateFlashcards,
);
router.get('/flashcards', validate({ query: listFlashcardsQuerySchema }), listFlashcards);
router.patch(
  '/flashcards/:id/review',
  validateObjectIdParam('id'),
  validate({ body: reviewFlashcardBodySchema }),
  reviewFlashcard,
);
router.delete('/flashcards/:id', validateObjectIdParam('id'), deleteFlashcard);

export default router;
