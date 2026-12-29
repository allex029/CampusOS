import helmet from 'helmet';
import cors from 'cors';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export function isOriginAllowed(origin, allowedOrigins = env.corsOrigins) {
  if (!origin) return true;
  if (!Array.isArray(allowedOrigins) || allowedOrigins.length === 0) return false;
  return allowedOrigins.includes(origin);
}

export function buildCorsOptions(allowedOrigins = env.corsOrigins) {
  return {
    origin(origin, callback) {
      if (isOriginAllowed(origin, allowedOrigins)) {
        return callback(null, true);
      }
      const err = new AppError(403, 'FORBIDDEN', 'Origin not allowed by CORS policy');
      err.name = 'CorsError';
      return callback(err);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-CampusOS-Client'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  };
}

export function buildHelmetOptions({ isProd = env.isProd } = {}) {
  return {
    // Strict API-safe CSP: CampusOS API serves JSON, not executable HTML documents.
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: true,
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'no-referrer' },
    hsts: isProd ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
    xContentTypeOptions: true,
    xFrameOptions: { action: 'deny' },
  };
}

export function applySecurityMiddleware(app) {
  app.use(helmet(buildHelmetOptions()));
  app.use(cors(buildCorsOptions()));
}
