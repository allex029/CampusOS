import { Router } from 'express';
import { validate, validateObjectIdParam } from '../middleware/validate.js';
import { listNotificationsQuerySchema } from '../validators/notification.validator.js';
import {
  getNotifications,
  readAllNotifications,
  readNotification,
} from '../controllers/notification.controller.js';

const router = Router();

router.get('/notifications', validate({ query: listNotificationsQuerySchema }), getNotifications);
router.post('/notifications/read-all', readAllNotifications);
router.patch('/notifications/:id/read', validateObjectIdParam('id'), readNotification);

export default router;
