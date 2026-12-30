import { Router } from 'express';
import { enforceDailyAiQuota } from '../middleware/aiQuota.js';
import { chatRateLimiter } from '../middleware/rateLimit.js';
import { validate, validateObjectIdParam } from '../middleware/validate.js';
import {
  generateMcqBodySchema,
  listMcqsQuerySchema,
  scoreMcqBodySchema,
} from '../validators/mcq.validator.js';
import {
  deleteMcq,
  generateMcqs,
  getMcq,
  listMcqs,
  scoreMcq,
} from '../controllers/mcq.controller.js';

const router = Router();

router.post(
  '/mcqs/generate',
  chatRateLimiter,
  enforceDailyAiQuota,
  validate({ body: generateMcqBodySchema }),
  generateMcqs,
);
router.get('/mcqs', validate({ query: listMcqsQuerySchema }), listMcqs);
router.get('/mcqs/:id', validateObjectIdParam('id'), getMcq);
router.post(
  '/mcqs/:id/score',
  validateObjectIdParam('id'),
  validate({ body: scoreMcqBodySchema }),
  scoreMcq,
);
router.delete('/mcqs/:id', validateObjectIdParam('id'), deleteMcq);

export default router;
