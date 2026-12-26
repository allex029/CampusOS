import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

export function validate({ body, query, params } = {}) {
  return (req, _res, next) => {
    const issues = [];
    if (body) {
      const r = body.safeParse(req.body);
      if (!r.success) {
        issues.push(...formatIssues('body', r.error.issues));
      } else {
        req.body = r.data;
      }
    }
    if (query) {
      const r = query.safeParse(req.query);
      if (!r.success) {
        issues.push(...formatIssues('query', r.error.issues));
      } else {
        req.validatedQuery = r.data;
      }
    }
    if (params) {
      const r = params.safeParse(req.params);
      if (!r.success) {
        issues.push(...formatIssues('params', r.error.issues));
      } else {
        req.params = r.data;
      }
    }
    if (issues.length > 0) {
      return next(new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', issues));
    }
    return next();
  };
}

export function validateObjectIdParam(paramName = 'id') {
  return (req, _res, next) => {
    const value = req.params[paramName];
    if (!mongoose.Types.ObjectId.isValid(value)) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', `Invalid ${paramName} identifier`, [
          { path: `params.${paramName}`, message: 'Must be a valid 24-character hex ID' },
        ]),
      );
    }
    return next();
  };
}

function formatIssues(location, zodIssues) {
  return zodIssues.map((issue) => ({
    path: [location, ...issue.path].join('.'),
    message: issue.message,
  }));
}
