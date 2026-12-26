import { logger } from './config/logger.js';

export async function startWorkers() {
  logger.info('Worker runtime baseline loaded');
  return async () => {
    logger.info('Worker runtime stopped');
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startWorkers().catch((err) => {
    logger.fatal({ err }, 'Worker startup failed');
    process.exit(1);
  });
}
