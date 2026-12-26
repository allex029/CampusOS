import helmet from 'helmet';
import cors from 'cors';
import { env } from '../config/env.js';

export function applySecurityMiddleware(app) {
  app.use(helmet());
  app.use(cors({ origin: env.corsOrigins, credentials: true }));
}
