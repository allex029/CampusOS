import { DocumentSummary } from '../models/DocumentSummary.js';
import { Errors } from '../utils/AppError.js';
import { parsePagination, sendPaginated } from '../utils/pagination.js';
import { generateSummary } from '../services/summary.service.js';

export async function generateDocumentSummary(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const { documentId, scope, startPage, endPage } = req.body;

    const summary = await generateSummary({
      userId,
      documentId,
      scope,
      startPage,
      endPage,
    });

    return res.status(201).json({ data: summary.toJSON() });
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
