export class AppError extends Error {
  constructor(statusCode, code, message, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

export const Errors = {
  badRequest: (msg = 'Bad request', details) => new AppError(400, 'BAD_REQUEST', msg, details),
  validation: (msg = 'Validation failed', details) =>
    new AppError(400, 'VALIDATION_ERROR', msg, details),
  invalidFile: (msg = 'Invalid file upload', details) =>
    new AppError(400, 'INVALID_FILE', msg, details),
  unsupportedMedia: (msg = 'Unsupported media type') =>
    new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', msg),
  payloadTooLarge: (msg = 'Payload exceeds size limit') =>
    new AppError(413, 'PAYLOAD_TOO_LARGE', msg),
  unauthorized: (msg = 'Authentication required') => new AppError(401, 'UNAUTHORIZED', msg),
  forbidden: (msg = 'Access denied') => new AppError(403, 'FORBIDDEN', msg),
  notFound: (msg = 'Resource not found') => new AppError(404, 'NOT_FOUND', msg),
  conflict: (msg = 'Resource conflict') => new AppError(409, 'CONFLICT', msg),
  scannedPdf: (msg = 'Scanned PDF contains no extractable text') =>
    new AppError(422, 'SCANNED_PDF_ERROR', msg),
  rateLimited: (msg = 'Too many requests, please try again later') =>
    new AppError(429, 'RATE_LIMITED', msg),
  llmRateLimited: (msg = 'AI service rate limit reached. Please retry shortly.') =>
    new AppError(429, 'LLM_RATE_LIMITED', msg),
  llmTimeout: (msg = 'AI service timed out. Please try again.') =>
    new AppError(504, 'LLM_TIMEOUT', msg),
  llmUnavailable: (msg = 'AI service is temporarily unavailable.') =>
    new AppError(503, 'LLM_UNAVAILABLE', msg),
  serviceUnavailable: (msg = 'Service temporarily unavailable') =>
    new AppError(503, 'SERVICE_UNAVAILABLE', msg),
  internal: (msg = 'Internal server error') => new AppError(500, 'INTERNAL_ERROR', msg),
};
