import mongoose from 'mongoose';
import { Document } from '../models/Document.js';
import { McqSet } from '../models/McqSet.js';
import { MockTest } from '../models/MockTest.js';
import { Errors } from '../utils/AppError.js';
import { downloadBuffer } from './gridfs.service.js';
import { generateMcqsFromPages } from './mcq.service.js';
import { extractPdfPages } from './pdf.service.js';

export function computeRemainingSeconds(expiresAt, nowMs = Date.now()) {
  if (!expiresAt) return 0;
  const expMs = new Date(expiresAt).getTime();
  if (Number.isNaN(expMs)) return 0;
  return Math.max(0, Math.floor((expMs - nowMs) / 1000));
}

export function buildGradedResults(questions = [], answers = []) {
  let score = 0;
  const results = questions.map((q, index) => {
    const selectedIndex = Number.isInteger(answers[index]) ? answers[index] : -1;
    const isCorrect = selectedIndex === q.correctIndex;
    if (isCorrect) score += 1;
    return {
      index,
      selectedIndex,
      correctIndex: q.correctIndex,
      isCorrect,
      page: q.page,
      topic: q.topic || '',
      explanation: q.explanation || '',
    };
  });

  const total = questions.length;
  const percentage = total === 0 ? 0 : Number(((score / total) * 100).toFixed(1));
  return { score, total, percentage, results };
}

/**
 * Serializes a MockTest for API responses.
 * CRITICAL SECURITY INVARIANT: NEVER exposes `correctIndex`, `explanation`, `score`, or `percentage`
 * while `status === 'in_progress'`.
 */
export function sanitizeMockTestForResponse(mockTestDoc, nowMs = Date.now()) {
  const raw = typeof mockTestDoc.toJSON === 'function' ? mockTestDoc.toJSON() : { ...mockTestDoc };
  const isSubmitted = raw.status === 'submitted';

  const questions = (raw.questions || []).map((q) => {
    const base = {
      question: q.question,
      options: Array.isArray(q.options) ? q.options : [],
      page: q.page,
      topic: q.topic || '',
    };
    if (isSubmitted) {
      return {
        ...base,
        correctIndex: q.correctIndex,
        explanation: q.explanation || '',
      };
    }
    return base;
  });

  const basePayload = {
    ...raw,
    questions,
    remainingSeconds: isSubmitted ? 0 : computeRemainingSeconds(raw.expiresAt, nowMs),
    score: isSubmitted ? raw.score : null,
    percentage: isSubmitted ? raw.percentage : null,
  };

  if (isSubmitted) {
    basePayload.results = buildGradedResults(raw.questions || [], raw.answers || []).results;
  }

  return basePayload;
}

export async function finalizeMockTest(mockTest, { autoSubmitted = false, now = new Date() } = {}) {
  const normalizedAnswers = mockTest.questions.map((_q, idx) => {
    const val = mockTest.answers?.[idx];
    return Number.isInteger(val) && val >= -1 && val <= 3 ? val : -1;
  });
  const graded = buildGradedResults(mockTest.questions, normalizedAnswers);

  mockTest.answers = normalizedAnswers;
  mockTest.score = graded.score;
  mockTest.total = graded.total;
  mockTest.percentage = graded.percentage;
  mockTest.status = 'submitted';
  mockTest.submittedAt = now;
  mockTest.autoSubmitted = Boolean(autoSubmitted);
  await mockTest.save();

  return mockTest;
}

export async function autoSubmitIfExpired(mockTest, now = new Date()) {
  if (!mockTest || mockTest.status !== 'in_progress') {
    return { expired: false, test: mockTest };
  }
  const expiresMs = new Date(mockTest.expiresAt).getTime();
  if (now.getTime() >= expiresMs) {
    await finalizeMockTest(mockTest, { autoSubmitted: true, now });
    return { expired: true, test: mockTest };
  }
  return { expired: false, test: mockTest };
}

export async function createMockTest({
  userId,
  title,
  documentId,
  mcqSetId,
  questionCount,
  durationMinutes = 15,
}) {
  let questions;
  let resolvedDocId;
  let resolvedDocName;
  let resolvedMcqSetId = null;
  let resolvedTitle = title ? String(title).trim() : '';
  let modelUsed;

  if (mcqSetId) {
    if (!mongoose.Types.ObjectId.isValid(mcqSetId)) {
      throw Errors.notFound('MCQ set not found.');
    }
    const mcqSet = await McqSet.findOne({ _id: mcqSetId, userId });
    if (!mcqSet) {
      throw Errors.notFound('MCQ set not found.');
    }
    const sourceQuestions = mcqSet.questions || [];
    const desiredCount = questionCount
      ? Math.min(questionCount, sourceQuestions.length)
      : sourceQuestions.length;
    questions = sourceQuestions.slice(0, desiredCount).map((q) => ({
      question: q.question,
      options: [...q.options],
      correctIndex: q.correctIndex,
      explanation: q.explanation || '',
      page: q.page,
      topic: q.topic || '',
    }));
    resolvedDocId = mcqSet.documentId || null;
    resolvedDocName = mcqSet.documentName || '';
    resolvedMcqSetId = mcqSet._id;
    resolvedTitle = resolvedTitle || `${mcqSet.title} (Mock Test)`;
    modelUsed = mcqSet.model || '';
  } else if (documentId) {
    if (!mongoose.Types.ObjectId.isValid(documentId)) {
      throw Errors.notFound('Document not found.');
    }
    const doc = await Document.findOne({ _id: documentId, userId });
    if (!doc) {
      throw Errors.notFound('Document not found.');
    }
    if (doc.status !== 'ready') {
      throw Errors.badRequest('Document must be fully processed (ready) before starting a mock test.');
    }
    const buffer = await downloadBuffer(doc.fileId);
    const { pages, pageCount } = await extractPdfPages(buffer);
    const count = Math.min(25, Math.max(3, questionCount || 8));
    // generateMcqsFromPages handles stub mode and bounded JSON validation
    const generated = await generateMcqsFromPages({
      documentName: doc.name,
      pages,
      pageCount,
      count,
    });
    questions = generated.questions.map((q) => ({
      question: q.question,
      options: [...q.options],
      correctIndex: q.correctIndex,
      explanation: q.explanation || '',
      page: q.page,
      topic: q.topic || '',
    }));
    resolvedDocId = doc._id;
    resolvedDocName = doc.name;
    resolvedTitle = resolvedTitle || generated.title || `${doc.name.replace(/\.pdf$/i, '')} Mock Test`;
    modelUsed = generated.model || '';
  } else {
    throw Errors.validation('Provide either documentId or mcqSetId to start a mock test.');
  }

  if (questions.length === 0) {
    throw Errors.badRequest('No questions available to create a mock test.');
  }

  const startedAt = new Date();
  const expiresAt = new Date(startedAt.getTime() + durationMinutes * 60_000);
  const mockTest = await MockTest.create({
    userId,
    documentId: resolvedDocId,
    documentName: resolvedDocName,
    mcqSetId: resolvedMcqSetId,
    title: resolvedTitle.slice(0, 160),
    durationMinutes,
    startedAt,
    expiresAt,
    submittedAt: null,
    autoSubmitted: false,
    status: 'in_progress',
    questions,
    answers: questions.map(() => -1),
    score: null,
    total: questions.length,
    percentage: null,
    model: modelUsed,
  });

  return sanitizeMockTestForResponse(mockTest, startedAt.getTime());
}

export async function listMockTests({ userId, status, skip = 0, limit = 20, sort = { createdAt: -1 } }) {
  const filter = { userId };
  if (status) filter.status = status;

  const [docs, total] = await Promise.all([
    MockTest.find(filter).sort(sort).skip(skip).limit(limit),
    MockTest.countDocuments(filter),
  ]);

  const now = new Date();
  const items = [];
  for (const doc of docs) {
    await autoSubmitIfExpired(doc, now);
    items.push(sanitizeMockTestForResponse(doc, now.getTime()));
  }

  return { items, total };
}

export async function getMockTestById({ userId, id, now = new Date() }) {
  const mockTest = await MockTest.findOne({ _id: id, userId });
  if (!mockTest) {
    throw Errors.notFound('Mock test not found.');
  }

  await autoSubmitIfExpired(mockTest, now);
  return sanitizeMockTestForResponse(mockTest, now.getTime());
}

export async function saveMockTestAnswers({ userId, id, answers, now = new Date() }) {
  const mockTest = await MockTest.findOne({ _id: id, userId });
  if (!mockTest) {
    throw Errors.notFound('Mock test not found.');
  }

  if (mockTest.status === 'submitted') {
    throw Errors.conflict('Mock test has already been submitted and answers cannot be modified.');
  }

  const { expired } = await autoSubmitIfExpired(mockTest, now);
  if (expired) {
    throw Errors.conflict('Mock test timer expired; your test was automatically submitted.');
  }

  if (answers.length !== mockTest.questions.length) {
    throw Errors.validation(
      `Expected ${mockTest.questions.length} answers, received ${answers.length}.`,
    );
  }

  mockTest.answers = answers.map((a) => (Number.isInteger(a) && a >= -1 && a <= 3 ? a : -1));
  await mockTest.save();

  return sanitizeMockTestForResponse(mockTest, now.getTime());
}

export async function submitMockTest({ userId, id, answers, now = new Date() }) {
  const mockTest = await MockTest.findOne({ _id: id, userId });
  if (!mockTest) {
    throw Errors.notFound('Mock test not found.');
  }

  if (mockTest.status === 'submitted') {
    throw Errors.conflict('Mock test has already been submitted.');
  }

  const isExpired = now.getTime() >= new Date(mockTest.expiresAt).getTime();

  // Only accept incoming answers if submitted BEFORE server-enforced deadline
  if (!isExpired && Array.isArray(answers)) {
    if (answers.length !== mockTest.questions.length) {
      throw Errors.validation(
        `Expected ${mockTest.questions.length} answers, received ${answers.length}.`,
      );
    }
    mockTest.answers = answers.map((a) => (Number.isInteger(a) && a >= -1 && a <= 3 ? a : -1));
  }

  await finalizeMockTest(mockTest, { autoSubmitted: isExpired, now });
  return sanitizeMockTestForResponse(mockTest, now.getTime());
}
