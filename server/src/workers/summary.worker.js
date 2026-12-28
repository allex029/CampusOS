import { Worker } from 'bullmq';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { JOB_NAMES, QUEUE_NAMES } from '../jobs/constants.js';
import { enqueueSummaryJob } from '../services/reminder.service.js';
import { processSummaryJob, sweepPausedSummaryJobs } from '../services/summary.service.js';

const SWEEP_INTERVAL_MS = 30_000;

export function startSummaryWorker(connection, options = {}) {
  const defaultConcurrency =
    env.SUMMARY_PROVIDER === 'nvidia' ? env.NVIDIA_CONCURRENCY || 2 : 1;

  const worker = new Worker(
    QUEUE_NAMES.DOCUMENT_SUMMARIES,
    async (job) => {
      if (job.name !== JOB_NAMES.SUMMARIZE_PDF) {
        logger.warn({ jobId: job.id, jobName: job.name }, 'Ignoring unexpected summary job name');
        return null;
      }

      const { summaryJobId, userId, documentId } = job.data ?? {};
      if (!summaryJobId || !userId || !documentId) {
        logger.error({ jobId: job.id, data: job.data }, 'Summary job missing required IDs');
        return null;
      }

      logger.info({ jobId: job.id, summaryJobId, userId, documentId }, 'Processing summary job');
      const result = await processSummaryJob({
        summaryJobId,
        userId,
        documentId,
        scheduleResume: async (delayMs, resumeAttempt) => {
          await enqueueSummaryJob({
            summaryJobId,
            userId,
            documentId,
            delayMs,
            resumeAttempt,
          });
        },
      });

      return result ? { status: result.status, completedBatches: result.completedBatches } : null;
    },
    {
      connection,
      concurrency: options.concurrency ?? defaultConcurrency,
    },
  );

  // Auto-resume overdue paused jobs on worker startup and periodically (survives restarts!)
  const runSweep = () => {
    sweepPausedSummaryJobs({ enqueueFn: enqueueSummaryJob }).catch((err) =>
      logger.warn({ err }, 'Paused summary job sweep failed'),
    );
  };
  runSweep();
  const sweepTimer = setInterval(runSweep, options.sweepIntervalMs ?? SWEEP_INTERVAL_MS);
  if (typeof sweepTimer.unref === 'function') sweepTimer.unref();

  const originalClose = worker.close.bind(worker);
  worker.close = async (...args) => {
    clearInterval(sweepTimer);
    return originalClose(...args);
  };

  worker.on('completed', (job) => {
    logger.info({ jobId: job?.id, summaryJobId: job?.data?.summaryJobId }, 'Summary job tick completed');
  });

  worker.on('failed', (job, err) => {
    logger.error(
      { err, jobId: job?.id, summaryJobId: job?.data?.summaryJobId },
      'Summary job failed',
    );
  });

  return worker;
}

export default startSummaryWorker;
