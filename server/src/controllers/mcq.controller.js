import { McqSet } from '../models/McqSet.js';
import { Errors } from '../utils/AppError.js';
import { parsePagination, sendPaginated } from '../utils/pagination.js';
import { generateAndSaveMcqSet, scoreMcqSetById } from '../services/mcq.service.js';

export async function generateMcqs(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const { documentId, count } = req.body;

    const mcqSet = await generateAndSaveMcqSet({ userId, documentId, count });
    return res.status(201).json({ data: mcqSet });
  } catch (err) {
    return next(err);
  }
}

export async function listMcqs(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const queryParams = req.validatedQuery ?? req.query;
    const { page, limit, skip, sort } = parsePagination(queryParams, {
      allowedSortBy: ['createdAt', 'title'],
      defaultSortBy: 'createdAt',
      defaultSortOrder: -1,
    });

    const filter = { userId };
    if (queryParams.documentId) {
      filter.documentId = queryParams.documentId;
    }

    const [items, total] = await Promise.all([
      McqSet.find(filter).sort(sort).skip(skip).limit(limit),
      McqSet.countDocuments(filter),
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

export async function getMcq(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const mcqSet = await McqSet.findOne({ _id: req.params.id, userId });
    if (!mcqSet) {
      throw Errors.notFound('MCQ set not found.');
    }
    return res.status(200).json({ data: mcqSet.toJSON() });
  } catch (err) {
    return next(err);
  }
}

export async function scoreMcq(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const { answers } = req.body;

    const result = await scoreMcqSetById({
      userId,
      mcqSetId: req.params.id,
      answers,
    });
    return res.status(200).json({ data: result });
  } catch (err) {
    return next(err);
  }
}

export async function deleteMcq(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const mcqSet = await McqSet.findOneAndDelete({ _id: req.params.id, userId });
    if (!mcqSet) {
      throw Errors.notFound('MCQ set not found.');
    }
    return res.status(200).json({
      data: {
        id: String(mcqSet._id),
        deleted: true,
      },
    });
  } catch (err) {
    return next(err);
  }
}
