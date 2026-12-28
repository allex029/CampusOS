import { Worker } from 'bullmq';
import { logger } from '../config/logger.js';
import { JOB_NAMES, QUEUE_NAMES } from '../jobs/constants.js';
import { enqueueSummaryJob } from '../services/reminder.service.js';
import { processSummaryJob } from '../services/summary.service.js';

export function startSummaryWorker(connection, options = {}) {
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
        scheduleResume: async (delayMs) => {
          await enqueueSummaryJob({
            summaryJobId,
            userId,
            documentId,
            delayMs,
          });
        },
      });

      return result ? { status: result.status, completedBatches: result.completedBatches } : null;
    },
    {
      connection,
      concurrency: options.concurrency ?? 1,
    },
  );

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
