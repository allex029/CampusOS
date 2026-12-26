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
        return null;
      }

      logger.info(
        { jobId: job.id, documentId, userId, attempt: job.attemptsMade + 1 },
        'Starting document ingestion job',
      );

      return processDocumentIngestion({ documentId, userId, subjectId });
    },
    {
      connection,
      concurrency: options.concurrency ?? 2,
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
