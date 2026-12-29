import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import {
  generateRevisionPlanHandler,
  getAttendanceCalculatorHandler,
  getRevisionPlansHandler,
  getWeakTopicsHandler,
  saveRevisionPlanHandler,
} from '../controllers/planning.controller.js';
import {
  attendanceCalculatorQuerySchema,
  generateRevisionPlanSchema,
  saveRevisionPlanSchema,
} from '../validators/planning.validator.js';

const router = Router();

router.get('/planning/weak-topics', getWeakTopicsHandler);
router.get(
  '/planning/attendance-calculator',
  validate({ query: attendanceCalculatorQuerySchema }),
  getAttendanceCalculatorHandler,
);
router.post(
  '/planning/revision-plan/generate',
  validate({ body: generateRevisionPlanSchema }),
  generateRevisionPlanHandler,
);
router.get('/planning/revision-plan', getRevisionPlansHandler);
router.post(
  '/planning/revision-plan/save',
  validate({ body: saveRevisionPlanSchema }),
  saveRevisionPlanHandler,
);

export default router;
