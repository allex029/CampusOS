import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import crypto from 'node:crypto';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { applySecurityMiddleware } from './middleware/security.js';
import { authenticate } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { authRateLimiter } from './middleware/rateLimit.js';
import healthRoutes from './routes/health.routes.js';
import authRoutes from './routes/auth.routes.js';
import academicRoutes from './routes/academic.routes.js';
import ragRoutes from './routes/rag.routes.js';
import notificationsRoutes from './routes/notifications.routes.js';
import mcqRoutes from './routes/mcq.routes.js';
import summaryRoutes from './routes/summary.routes.js';
import flashcardRoutes from './routes/flashcard.routes.js';
import adminRoutes from './routes/admin.routes.js';
import planningRoutes from './routes/planning.routes.js';
import studyToolsRoutes from './routes/studyTools.routes.js';

const PROTECTED_PREFIXES = [
  '/me',
  '/subjects',
  '/assignments',
  '/exams',
  '/study-sessions',
  '/attendance',
  '/dashboard',
  '/documents',
  '/chat',
  '/chats',
  '/notifications',
  '/mcqs',
  '/summaries',
  '/flashcards',
  '/admin',
  '/planning',
  '/past-papers',
  '/mock-tests',
  '/exports',
];

function isProtectedPath(path) {
  return PROTECTED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.disable('etag');

  app.use((req, res, next) => {
    const reqId = req.headers['x-request-id'] || crypto.randomUUID();
    req.id = String(reqId);
    res.setHeader('x-request-id', req.id);
    next();
  });

  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.id,
      autoLogging: !env.isTest,
    }),
  );

  if (typeof applySecurityMiddleware === 'function') {
    applySecurityMiddleware(app);
  } else {
    app.use(helmet());
    app.use(
      cors({
        origin: env.corsOrigins,
        credentials: true,
      }),
    );
  }

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  // Public health endpoints
  app.use('/api/v1', healthRoutes);

  // Rate limit auth-related profile routes
  app.use('/api/v1/me', authRateLimiter);

  // Centrally enforce authentication and prevent cross-session browser caching on protected APIs
  app.use('/api/v1', (req, res, next) => {
    if (!isProtectedPath(req.path)) return next();
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Pragma', 'no-cache');
    // Force browsers running stale pre-rebuild cached bundles (missing current client header)
    // to purge their HTTP disk cache (preserving Firebase auth/cookies/storage).
    if (req.method === 'GET' && req.path === '/me' && req.headers['x-campusos-client'] !== '2') {
      res.setHeader('Clear-Site-Data', '"cache"');
    }
    return authenticate(req, res, next);
  });

  // Track-owned routers mounted under /api/v1
  app.use('/api/v1', authRoutes);
  app.use('/api/v1', academicRoutes);
  app.use('/api/v1', ragRoutes);
  app.use('/api/v1', notificationsRoutes);
  app.use('/api/v1', mcqRoutes);
  app.use('/api/v1', summaryRoutes);
  app.use('/api/v1', flashcardRoutes);
  app.use('/api/v1', adminRoutes);
  app.use('/api/v1', planningRoutes);
  app.use('/api/v1', studyToolsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp;
