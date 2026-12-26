import mongoose from 'mongoose';
import { Errors } from '../utils/AppError.js';

/**
 * Scope a Mongoose query filter to the authenticated user.
 * Sets `userId` last so caller-provided filters cannot override tenant isolation.
 */
export function withUserScope(req, filter = {}) {
  if (!req?.user?.id) {
    throw Errors.unauthorized('Authentication required');
  }
  return { ...filter, userId: req.user.id };
}

/**
 * Verify that `resource` exists and belongs to `userId`.
 *
 * By default this throws 404 NOT_FOUND on ownership mismatch (rather than 403)
 * to prevent resource ID enumeration / cross-tenant existence probing
 * (OWASP API1:2023 Broken Object Level Authorization).
 * Pass `{ forbidOnMismatch: true }` only where disclosing existence is intended.
 */
export function assertOwnership(
  resource,
  userId,
  { resourceName = 'Resource', forbidOnMismatch = false } = {},
) {
  if (!resource) {
    throw Errors.notFound(`${resourceName} not found`);
  }
  if (!userId) {
    throw Errors.unauthorized('Authentication required');
  }

  const ownerId =
    resource.userId && typeof resource.userId === 'object' && resource.userId._id
      ? resource.userId._id
      : resource.userId;

  if (!ownerId || String(ownerId) !== String(userId)) {
    if (forbidOnMismatch) {
      throw Errors.forbidden(`You do not have access to this ${resourceName.toLowerCase()}`);
    }
    throw Errors.notFound(`${resourceName} not found`);
  }

  return resource;
}

/**
 * Express middleware that loads a resource scoped to `req.user.id`.
 * Returns 404 whether the ID does not exist or belongs to another user,
 * preventing ID enumeration across tenants.
 */
export function requireOwnedResource(
  Model,
  paramName = 'id',
  { resourceName = Model?.modelName || 'Resource', attachAs = 'resource' } = {},
) {
  return async (req, _res, next) => {
    try {
      if (!req?.user?.id) {
        return next(Errors.unauthorized('Authentication required'));
      }

      const id = req.params?.[paramName];
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return next(
          Errors.validation(`Invalid ${paramName} identifier`, [
            { path: `params.${paramName}`, message: 'Must be a valid 24-character hex ID' },
          ]),
        );
      }

      const doc = await Model.findOne({ _id: id, userId: req.user.id });
      if (!doc) {
        return next(Errors.notFound(`${resourceName} not found`));
      }

      req[attachAs] = doc;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
