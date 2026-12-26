import { Router } from 'express';
import { getMe, updateMe } from '../controllers/auth.controller.js';
import { validate } from '../middleware/validate.js';
import { updateProfileSchema } from '../validators/auth.validator.js';

const router = Router();

router.get('/me', getMe);
router.patch('/me', validate({ body: updateProfileSchema }), updateMe);

export default router;
