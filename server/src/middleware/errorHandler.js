import { AppError } from '../utils/AppError.js';
import { logger } from '../config/logger.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', `Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err, req, res, _next) {
  const statusCode = err instanceof AppError ? err.statusCode : 500;
  const code = err instanceof AppError ? err.code : 'INTERNAL_ERROR';
  const message =
    err instanceof AppError ? err.message : 'An unexpected internal error occurred';

  if (statusCode >= 500) {
    logger.error({ err, requestId: req.id }, 'Unhandled server error');
  }

  return res.status(statusCode).json({
    error: {
      code,
      message,
      ...(err?.details ? { details: err.details } : {}),
      requestId: req.id,
    },
  });
}
