import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { connectDB, disconnectDB } from './config/db.js';
import { logger } from './config/logger.js';
import { closeQueues } from './services/queue.service.js';
import { closeRedis, getQueueRedis } from './services/redis.service.js';
import { startReminderWorker } from './workers/reminder.worker.js';

export async function startWorkers() {
  const connection = getQueueRedis();
  const activeWorkers = [];

  // Publish worker heartbeat to Redis for Admin System Health monitoring
  const writeHeartbeat = () => {
    try {
      if (connection && typeof connection.set === 'function') {
        connection
          .set(
            'campusos:worker:heartbeat',
            JSON.stringify({ timestamp: new Date().toISOString(), pid: process.pid }),
            'EX',
            60,
          )
          .catch(() => {});
      }
    } catch {
      // Ignore heartbeat errors
    }
  };
  writeHeartbeat();
  const heartbeatTimer = setInterval(writeHeartbeat, 15_000);
  if (typeof heartbeatTimer.unref === 'function') heartbeatTimer.unref();

  const reminderWorker = startReminderWorker(connection);
  activeWorkers.push(reminderWorker);

  try {
    const docWorkerModule = await import('./workers/document.worker.js');
    if (typeof docWorkerModule.startDocumentWorker === 'function') {
      const docWorker = await docWorkerModule.startDocumentWorker(connection);
      if (docWorker) activeWorkers.push(docWorker);
      logger.info('Document ingestion worker loaded and started');
    } else {
      logger.warn('document.worker.js does not export startDocumentWorker; skipping');
    }
  } catch (err) {
    if (err?.code === 'ERR_MODULE_NOT_FOUND' || /Cannot find module/.test(err?.message ?? '')) {
      logger.warn('Document worker module not yet present; running reminder worker only');
    } else {
      logger.error({ err }, 'Failed to start document worker');
      throw err;
    }
  }

  try {
    const summaryWorkerModule = await import('./workers/summary.worker.js');
    if (typeof summaryWorkerModule.startSummaryWorker === 'function') {
      const summaryWorker = await summaryWorkerModule.startSummaryWorker(connection);
      if (summaryWorker) activeWorkers.push(summaryWorker);
      logger.info('Document summary worker loaded and started');
    } else {
      logger.warn('summary.worker.js does not export startSummaryWorker; skipping');
    }
  } catch (err) {
    if (err?.code === 'ERR_MODULE_NOT_FOUND' || /Cannot find module/.test(err?.message ?? '')) {
      logger.warn('Summary worker module not yet present; continuing without it');
    } else {
      logger.error({ err }, 'Failed to start summary worker');
      throw err;
    }
  }

  let stopped = false;
  return async () => {
    if (stopped) return;
    stopped = true;
    clearInterval(heartbeatTimer);
    logger.info({ count: activeWorkers.length }, 'Stopping BullMQ workers');
    await Promise.all(
      activeWorkers.map((worker) =>
        typeof worker?.close === 'function'
          ? worker.close().catch((err) => logger.error({ err }, 'Error closing worker'))
          : Promise.resolve(),
      ),
    );
    await closeQueues().catch((err) => logger.error({ err }, 'Error closing queues'));
    await closeRedis().catch((err) => logger.error({ err }, 'Error closing Redis connections'));
    logger.info('Worker runtime stopped');
  };
}

async function runStandalone() {
  await connectDB();
  const stopWorkers = await startWorkers();

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Worker graceful shutdown initiated');
    await stopWorkers();
    await disconnectDB().catch((err) => logger.error({ err }, 'Error disconnecting MongoDB'));
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectRun) {
  runStandalone().catch((err) => {
    logger.fatal({ err }, 'Worker startup failed');
    process.exit(1);
  });
}
