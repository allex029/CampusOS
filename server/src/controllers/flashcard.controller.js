import { sendPaginated } from '../utils/pagination.js';
import {
  deleteFlashcard as deleteFlashcardRecord,
  generateFlashcardsForDocument,
  listFlashcards as listUserFlashcards,
  reviewFlashcard as recordFlashcardReview,
} from '../services/flashcard.service.js';

export async function generateFlashcards(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const { documentId, count } = req.body;
    const cards = await generateFlashcardsForDocument({ userId, documentId, count });
    return res.status(201).json({ data: cards });
  } catch (err) {
    return next(err);
  }
}

export async function listFlashcards(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const queryParams = req.validatedQuery ?? req.query;
    const { data, page, limit, total } = await listUserFlashcards({ userId, queryParams });
    return sendPaginated(res, data, page, limit, total);
  } catch (err) {
    return next(err);
  }
}

export async function reviewFlashcard(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const { confidence } = req.body;
    const card = await recordFlashcardReview({
      userId,
      flashcardId: req.params.id,
      confidence,
    });
    return res.status(200).json({ data: card });
  } catch (err) {
    return next(err);
  }
}

export async function deleteFlashcard(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const result = await deleteFlashcardRecord({
      userId,
      flashcardId: req.params.id,
    });
    return res.status(200).json({ data: result });
  } catch (err) {
    return next(err);
  }
}
