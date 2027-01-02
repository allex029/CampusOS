import { Worker } from 'bullmq';
import { logger } from '../config/logger.js';
import { processDocumentIngestion } from '../services/rag.service.js';

export const DOCUMENT_QUEUE_NAME = 'document-ingestion';
export const DOCUMENT_JOB_NAME = 'ingest-pdf';

export function startDocumentWorker(connection, options = {}) {
  const worker = new Worker(
    DOCUMENT_QUEUE_NAME,
    async (job) => {
      if (job.name !== DOCUMENT_JOB_NAME) {
        logger.warn({ jobId: job.id, jobName: job.name }, 'Ignoring unexpected document job name');
        return null;
      }

      const { documentId, userId, subjectId } = job.data ?? {};
      if (!documentId || !userId) {
        logger.error({ jobId: job.id, data: job.data }, 'Document ingestion job missing required IDs');
        throw new Error(`Document ingestion job ${job.id} is missing required documentId or userId`);
      }

      const maxAttempts = job.opts?.attempts ?? 1;
      const finalAttempt = job.attemptsMade + 1 >= maxAttempts;

      logger.info(
        { jobId: job.id, documentId, userId, attempt: job.attemptsMade + 1, maxAttempts },
        'Starting document ingestion job',
      );

      return processDocumentIngestion({ documentId, userId, subjectId, finalAttempt });
    },
    {
      connection,
      concurrency: options.concurrency ?? 1,
      // Local MiniLM embedding can block the event loop briefly on small free-tier CPUs;
      // extend lock duration so BullMQ does not prematurely stall active ingestion jobs.
      lockDuration: options.lockDuration ?? 180_000,
      stalledInterval: options.stalledInterval ?? 60_000,
      maxStalledCount: options.maxStalledCount ?? 2,
    },
  );

  worker.on('completed', (job) => {
    logger.info({ jobId: job?.id, documentId: job?.data?.documentId }, 'Document job completed');
  });

  worker.on('failed', (job, err) => {
    logger.error(
      { err, jobId: job?.id, documentId: job?.data?.documentId, attemptsMade: job?.attemptsMade },
      'Document job failed',
    );
  });

  return worker;
}

export default startDocumentWorker;
