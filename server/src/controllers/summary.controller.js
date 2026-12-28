import { env } from '../config/env.js';
import { DocumentSummary } from '../models/DocumentSummary.js';
import { SummaryJob } from '../models/SummaryJob.js';
import { Errors } from '../utils/AppError.js';
import { parsePagination, sendPaginated } from '../utils/pagination.js';
import { cancelSummaryJob, enqueueSummaryJob } from '../services/reminder.service.js';
import { createSummaryJob } from '../services/summary.service.js';

export async function generateDocumentSummary(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const { documentId, scope, startPage, endPage } = req.body;

    const { job, summary, cached, deduplicated } = await createSummaryJob({
      userId,
      documentId,
      scope,
      startPage,
      endPage,
      enqueueFn: enqueueSummaryJob,
    });

    const jobJson = job.toJSON();
    return res.status(deduplicated ? 200 : 202).json({
      data: {
        ...jobJson,
        cached: Boolean(cached),
        deduplicated: Boolean(deduplicated),
        ...(summary ? { summary: summary.toJSON() } : {}),
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function listSummaryJobs(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const queryParams = req.validatedQuery ?? req.query;
    const { page, limit, skip } = parsePagination(queryParams, {
      allowedSortBy: ['createdAt', 'updatedAt'],
      defaultSortBy: 'createdAt',
      defaultSortOrder: -1,
    });

    const filter = { userId };
    if (queryParams.documentId) filter.documentId = queryParams.documentId;
    if (queryParams.status) filter.status = queryParams.status;

    const [items, total] = await Promise.all([
      SummaryJob.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      SummaryJob.countDocuments(filter),
    ]);

    return sendPaginated(
      res,
      items.map((item) => item.toJSON()),
      page,
      limit,
      total,
    );
  } catch (err) {
    return next(err);
  }
}

export async function getSummaryJobStatus(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const job = await SummaryJob.findOne({ _id: req.params.jobId, userId });
    if (!job) {
      throw Errors.notFound('Summary job not found.');
    }

    const payload = job.toJSON();
    if (job.status === 'completed' && job.summaryId) {
      const summary = await DocumentSummary.findOne({ _id: job.summaryId, userId });
      if (summary) {
        payload.summary = summary.toJSON();
      }
    }

    return res.status(200).json({ data: payload });
  } catch (err) {
    return next(err);
  }
}

export async function cancelSummaryJobHandler(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const job = await SummaryJob.findOne({ _id: req.params.jobId, userId });
    if (!job) {
      throw Errors.notFound('Summary job not found.');
    }

    if (job.status === 'completed') {
      throw Errors.conflict('Completed summary jobs cannot be cancelled.');
    }

    if (job.status !== 'cancelled') {
      job.status = 'cancelled';
      job.cancelledAt = new Date();
      job.estimatedRemainingSeconds = 0;
      await job.save();
    }

    await cancelSummaryJob(String(job._id), job.resumeAttempt || 0);

    return res.status(200).json({ data: job.toJSON() });
  } catch (err) {
    return next(err);
  }
}

export async function retrySummaryJobHandler(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const job = await SummaryJob.findOne({ _id: req.params.jobId, userId });
    if (!job) {
      throw Errors.notFound('Summary job not found.');
    }

    if (!['paused', 'failed', 'cancelled'].includes(job.status)) {
      throw Errors.conflict(`Cannot retry a job in "${job.status}" state.`);
    }

    job.status = 'queued';
    job.error = null;
    job.resumeAt = null;
    job.resumeAttempt = (job.resumeAttempt || 0) + 1;
    await job.save();

    const enqueued = await enqueueSummaryJob({
      summaryJobId: String(job._id),
      userId,
      documentId: String(job.documentId),
      resumeAttempt: job.resumeAttempt,
    });
    if (!enqueued) {
      job.status = 'failed';
      job.error = 'Summary queue is temporarily unavailable. Please try again.';
      await job.save();
      throw Errors.serviceUnavailable('Summary queue is temporarily unavailable.');
    }

    return res.status(202).json({
      data: {
        ...job.toJSON(),
        activeProvider: env.SUMMARY_PROVIDER,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function listSummaries(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const queryParams = req.validatedQuery ?? req.query;
    const { page, limit, skip, sort } = parsePagination(queryParams, {
      allowedSortBy: ['createdAt', 'documentName', 'startPage', 'chunkCount'],
      defaultSortBy: 'createdAt',
      defaultSortOrder: -1,
    });

    const filter = { userId };
    if (queryParams.documentId) {
      filter.documentId = queryParams.documentId;
    }

    const [items, total] = await Promise.all([
      DocumentSummary.find(filter).sort(sort).skip(skip).limit(limit),
      DocumentSummary.countDocuments(filter),
    ]);

    return sendPaginated(
      res,
      items.map((item) => item.toJSON()),
      page,
      limit,
      total,
    );
  } catch (err) {
    return next(err);
  }
}

export async function getSummary(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const summary = await DocumentSummary.findOne({ _id: req.params.id, userId });
    if (!summary) {
      throw Errors.notFound('Summary not found.');
    }
    return res.status(200).json({ data: summary.toJSON() });
  } catch (err) {
    return next(err);
  }
}

export async function deleteSummary(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const deleted = await DocumentSummary.findOneAndDelete({ _id: req.params.id, userId });
    if (!deleted) {
      throw Errors.notFound('Summary not found.');
    }
    return res.status(200).json({
      data: {
        id: String(deleted._id),
        deleted: true,
      },
    });
  } catch (err) {
    return next(err);
  }
}
