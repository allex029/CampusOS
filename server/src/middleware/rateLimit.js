const noopLimiter = (_req, _res, next) => next();

export const authRateLimiter = noopLimiter;
export const uploadRateLimiter = noopLimiter;
export const chatRateLimiter = noopLimiter;
