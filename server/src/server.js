import http from 'node:http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDB, disconnectDB } from './config/db.js';
import { closeQueues } from './services/queue.service.js';
import { closeRedis } from './services/redis.service.js';
import { createApp } from './app.js';

let server;
let embeddedWorkerCleanup = null;

async function start() {
  await connectDB();

  const app = createApp();
  server = http.createServer(app);

  server.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'CampusOS API server listening');
  });

  if (env.EMBEDDED_WORKER) {
    logger.info('Starting embedded BullMQ workers in API process');
    const workerModule = await import('./worker.js');
    if (typeof workerModule.startWorkers === 'function') {
      embeddedWorkerCleanup = await workerModule.startWorkers();
    }
  }
}

async function shutdown(signal) {
  logger.info({ signal }, 'Graceful shutdown initiated');
  if (embeddedWorkerCleanup) {
    await embeddedWorkerCleanup().catch((err) =>
      logger.error({ err }, 'Error stopping embedded workers'),
    );
  } else {
    await closeQueues().catch((err) => logger.error({ err }, 'Error closing queues'));
    await closeRedis().catch((err) => logger.error({ err }, 'Error closing Redis connections'));
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDB().catch((err) => logger.error({ err }, 'Error disconnecting MongoDB'));
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start().catch((err) => {
  logger.fatal({ err }, 'Failed to start CampusOS server');
  process.exit(1);
});
