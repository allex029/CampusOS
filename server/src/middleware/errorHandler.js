import multer from 'multer';
import { AppError } from '../utils/AppError.js';
import { logger } from '../config/logger.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', `Route not found: ${req.method} ${req.originalUrl}`));
}

function normalizeError(err) {
  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      code: err.code,
      message: err.message,
      details: err.details,
    };
  }

  if (err?.name === 'PacingPauseError') {
    return {
      statusCode: 429,
      code: 'LLM_RATE_LIMITED',
      message: err.message || 'AI provider rate limit reached. Please try again shortly.',
    };
  }

  if (
    err?.name === 'CorsError' ||
    err?.code === 'CORS_NOT_ALLOWED' ||
    (typeof err?.message === 'string' && /not allowed by cors/i.test(err.message))
  ) {
    return {
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'Origin not allowed by CORS policy',
    };
  }

  if (
    err instanceof SyntaxError &&
    (err.status === 400 || err.statusCode === 400) &&
    'body' in err
  ) {
    return {
      statusCode: 400,
      code: 'BAD_REQUEST',
      message: 'Malformed JSON request body',
    };
  }

  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return {
      statusCode: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request payload exceeds size limit',
    };
  }

  if (err?.name === 'CastError') {
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: `Invalid value for ${err.path || 'parameter'}`,
      details: [{ path: err.path || 'parameter', message: 'Invalid value format' }],
    };
  }

  if (err?.name === 'ValidationError' && err?.errors && typeof err.errors === 'object') {
    const details = Object.values(err.errors).map((issue) => ({
      path: issue.path,
      message: issue.message,
    }));
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details,
    };
  }

  if (err?.code === 11000 || err?.code === 11001) {
    const fields = Object.keys(err.keyPattern || err.keyValue || {});
    const message =
      fields.length > 0
        ? `A record with the same ${fields.join(', ')} already exists`
        : 'Resource already exists';
    return {
      statusCode: 409,
      code: 'CONFLICT',
      message,
      ...(fields.length > 0
        ? { details: fields.map((field) => ({ path: field, message: 'Already exists' })) }
        : {}),
    };
  }

  if (err instanceof multer.MulterError || err?.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return {
        statusCode: 413,
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Uploaded file exceeds maximum allowed size',
      };
    }
    return {
      statusCode: 400,
      code: 'INVALID_FILE',
      message: err.message || 'Invalid file upload',
    };
  }

  return {
    statusCode: 500,
    code: 'INTERNAL_ERROR',
    message: 'An unexpected internal error occurred',
  };
}

export function errorHandler(err, req, res, _next) {
  const { statusCode, code, message, details } = normalizeError(err);

  if (statusCode >= 500) {
    logger.error({ err, requestId: req.id }, 'Unhandled server error');
  }

  return res.status(statusCode).json({
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
      requestId: req.id,
    },
  });
}
