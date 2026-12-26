import { Errors } from '../utils/AppError.js';

export async function authenticate(_req, _res, next) {
  return next(Errors.unauthorized('Authentication middleware not yet initialized'));
}
