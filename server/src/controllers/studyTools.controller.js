import { Assignment } from '../models/Assignment.js';
import { DocumentSummary } from '../models/DocumentSummary.js';
import { Exam } from '../models/Exam.js';
import { Flashcard } from '../models/Flashcard.js';
import { PastPaper } from '../models/PastPaper.js';
import { Errors } from '../utils/AppError.js';
import { parsePagination, sendPaginated } from '../utils/pagination.js';
import { buildCalendarIcs } from '../services/icsExport.service.js';
import {
  createMockTest,
  getMockTestById,
  listMockTests,
  saveMockTestAnswers,
  submitMockTest,
} from '../services/mockTest.service.js';
import {
  analyzePastPapers,
  createPastPaper,
  deletePastPaper,
} from '../services/pastPaper.service.js';
import {
  buildFlashcardsPdfBuffer,
  buildSummaryPdfBuffer,
  toSafeDownloadFilename,
} from '../services/pdfExport.service.js';

// --- Past-Paper Analyzer ---

export async function uploadPastPaperHandler(req, res, next) {
  try {
    const paper = await createPastPaper({
      userId: req.user.id,
      file: req.file,
      subjectId: req.body.subjectId,
      year: req.body.year,
      examType: req.body.examType,
    });
    return res.status(201).json({ data: paper });
  } catch (err) {
    return next(err);
  }
}

export async function listPastPapersHandler(req, res, next) {
  try {
    const query = req.validatedQuery || req.query;
    const { page, limit, skip, sort } = parsePagination(query, {
      allowedSortBy: ['createdAt', 'year', 'name'],
      defaultSortBy: 'createdAt',
      defaultSortOrder: -1,
    });
    const filter = { userId: req.user.id };
    if (query.subjectId) filter.subjectId = query.subjectId;

    const [items, total] = await Promise.all([
      PastPaper.find(filter).sort(sort).skip(skip).limit(limit),
      PastPaper.countDocuments(filter),
    ]);

    return sendPaginated(
      res,
      items.map((p) => p.toJSON()),
      page,
      limit,
      total,
    );
  } catch (err) {
    return next(err);
  }
}

export async function analyzePastPapersHandler(req, res, next) {
  try {
    const analysis = await analyzePastPapers({
      userId: req.user.id,
      paperIds: req.body.paperIds,
      subjectId: req.body.subjectId,
    });
    return res.status(200).json({ data: analysis });
  } catch (err) {
    return next(err);
  }
}

export async function deletePastPaperHandler(req, res, next) {
  try {
    const result = await deletePastPaper({ userId: req.user.id, id: req.params.id });
    return res.status(200).json({ data: result });
  } catch (err) {
    return next(err);
  }
}

// --- Mock Tests ---

export async function createMockTestHandler(req, res, next) {
  try {
    const created = await createMockTest({
      userId: req.user.id,
      title: req.body.title,
      documentId: req.body.documentId,
      mcqSetId: req.body.mcqSetId,
      questionCount: req.body.questionCount,
      durationMinutes: req.body.durationMinutes,
    });
    return res.status(201).json({ data: created });
  } catch (err) {
    return next(err);
  }
}

export async function listMockTestsHandler(req, res, next) {
  try {
    const query = req.validatedQuery || req.query;
    const { page, limit, skip, sort } = parsePagination(query, {
      allowedSortBy: ['createdAt', 'startedAt', 'expiresAt'],
      defaultSortBy: 'createdAt',
      defaultSortOrder: -1,
    });
    const { items, total } = await listMockTests({
      userId: req.user.id,
      status: query.status,
      skip,
      limit,
      sort,
    });
    return sendPaginated(res, items, page, limit, total);
  } catch (err) {
    return next(err);
  }
}

export async function getMockTestHandler(req, res, next) {
  try {
    const test = await getMockTestById({ userId: req.user.id, id: req.params.id });
    return res.status(200).json({ data: test });
  } catch (err) {
    return next(err);
  }
}

export async function saveMockTestAnswersHandler(req, res, next) {
  try {
    const test = await saveMockTestAnswers({
      userId: req.user.id,
      id: req.params.id,
      answers: req.body.answers,
    });
    return res.status(200).json({ data: test });
  } catch (err) {
    return next(err);
  }
}

export async function submitMockTestHandler(req, res, next) {
  try {
    const test = await submitMockTest({
      userId: req.user.id,
      id: req.params.id,
      answers: req.body?.answers,
    });
    return res.status(200).json({ data: test });
  } catch (err) {
    return next(err);
  }
}

// --- PDF & .ics Exports ---

export async function exportSummaryPdfHandler(req, res, next) {
  try {
    const summary = await DocumentSummary.findOne({ _id: req.params.id, userId: req.user.id });
    if (!summary) {
      return next(Errors.notFound('Document summary not found.'));
    }

    const pdfBuffer = buildSummaryPdfBuffer(summary.toJSON ? summary.toJSON() : summary);
    const filename = toSafeDownloadFilename(`${summary.documentName}_summary`, 'pdf');

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(pdfBuffer.length));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(pdfBuffer);
  } catch (err) {
    return next(err);
  }
}

export async function exportFlashcardsPdfHandler(req, res, next) {
  try {
    const query = req.validatedQuery || req.query;
    const filter = { userId: req.user.id };
    if (query.documentId) {
      filter.documentId = query.documentId;
    }

    const cards = await Flashcard.find(filter).sort({ documentName: 1, page: 1, createdAt: 1 });
    const serialized = cards.map((c) => (c.toJSON ? c.toJSON() : c));
    const filterLabel =
      query.documentId && serialized.length > 0 ? serialized[0].documentName : 'All Flashcards';

    const pdfBuffer = buildFlashcardsPdfBuffer(serialized, { filterLabel });
    const filename = toSafeDownloadFilename(
      query.documentId && serialized.length > 0 ? `${serialized[0].documentName}_flashcards` : 'campusos_flashcards',
      'pdf',
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(pdfBuffer.length));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(pdfBuffer);
  } catch (err) {
    return next(err);
  }
}

export async function exportCalendarIcsHandler(req, res, next) {
  try {
    const [exams, assignments] = await Promise.all([
      Exam.find({ userId: req.user.id }).populate('subjectId', 'name code').sort({ startsAt: 1 }),
      Assignment.find({
        userId: req.user.id,
        status: { $in: ['pending', 'in_progress'] },
      })
        .populate('subjectId', 'name code')
        .sort({ dueAt: 1 }),
    ]);

    const icsContent = buildCalendarIcs({
      exams: exams.map((e) => (e.toJSON ? e.toJSON() : e)),
      assignments: assignments.map((a) => (a.toJSON ? a.toJSON() : a)),
    });

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="campusos_calendar.ics"');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(icsContent);
  } catch (err) {
    return next(err);
  }
}
