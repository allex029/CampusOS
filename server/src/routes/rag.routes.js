import { Router } from 'express';
import { validate, validateObjectIdParam } from '../middleware/validate.js';
import { uploadPdfMiddleware } from '../middleware/upload.js';
import { enforceDailyAiQuota } from '../middleware/aiQuota.js';
import { chatRateLimiter, uploadRateLimiter } from '../middleware/rateLimit.js';
import {
  chatBodySchema,
  listChatsQuerySchema,
  listDocumentsQuerySchema,
  uploadDocumentBodySchema,
} from '../validators/rag.validator.js';
import {
  deleteDocument,
  getDocument,
  getDocumentStatus,
  listDocuments,
  uploadDocument,
} from '../controllers/document.controller.js';
import { askQuestion, getChat, listChats } from '../controllers/chat.controller.js';

const router = Router();

// Document routes
router.post(
  '/documents',
  uploadRateLimiter,
  uploadPdfMiddleware,
  validate({ body: uploadDocumentBodySchema }),
  uploadDocument,
);
router.get('/documents', validate({ query: listDocumentsQuerySchema }), listDocuments);
router.get('/documents/:id', validateObjectIdParam('id'), getDocument);
router.get('/documents/:id/status', validateObjectIdParam('id'), getDocumentStatus);
router.delete('/documents/:id', validateObjectIdParam('id'), deleteDocument);

// Chat routes
router.post('/chat', chatRateLimiter, enforceDailyAiQuota, validate({ body: chatBodySchema }), askQuestion);
router.get('/chats', validate({ query: listChatsQuerySchema }), listChats);
router.get('/chats/:id', validateObjectIdParam('id'), getChat);

export default router;
