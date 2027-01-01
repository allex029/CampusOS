import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Document } from '../models/Document.js';
import { DocumentSummary } from '../models/DocumentSummary.js';
import { SummaryJob } from '../models/SummaryJob.js';
import { Flashcard } from '../models/Flashcard.js';
import { McqSet } from '../models/McqSet.js';
import { Chat } from '../models/Chat.js';
import { Message } from '../models/Message.js';
import { NOTIFICATION_TYPES } from '../jobs/constants.js';
import { AppError, Errors } from '../utils/AppError.js';
import { buildAnswerKey, getCache, invalidateUserCaches, setCache } from './cache.service.js';
import { downloadBuffer, deleteFile } from './gridfs.service.js';
import { extractPdfPages } from './pdf.service.js';
import { chunkPages } from './chunker.service.js';
import { embedQuery, embedTexts } from './embedding.service.js';
import { addChunks, deleteDocumentChunks, queryChunks } from './vector.service.js';
import { generateGeneralAnswer, generateNotesAnswer } from './groq.service.js';
import { createNotificationOnce } from './notification.service.js';

export const INSUFFICIENT_CONTEXT_MESSAGE =
  'I could not find enough relevant information in your uploaded documents to answer this question. Try uploading relevant notes or broadening your search scope.';

const OVERVIEW_INTENT_PATTERNS = [
  /^\s*(please\s+)?(summar(y|ize|ise|ies|izing|ising)|summury|sumary|tldr|tl;dr|overview|synopsis|recap|outline|key\s+points?|main\s+(topics?|points?|ideas?|concepts?)|highlights?|takeaways?)\s*[.?!]*\s*$/i,
  /\b(summar(y|ize|ise|ies|izing|ising)|summury|sumary|tldr|tl;dr|overview|synopsis|recap|outline|analy[sz](e|is|ing)|analisis|review|explain|describe|break\s*down|tell\s+(me\s+)?(about|the)?|key\s+points?|main\s+(topics?|points?|ideas?|concepts?)|highlights?|takeaways?)\b.*\b(pdf|doc(ument)?s?|notes?|file|lecture|slides?|chapter|paper|uploaded|material)\b/i,
  /\b(pdf|doc(ument)?s?|notes?|file|lecture|slides?|chapter|paper)\b.*\b(about|cover(s|ed|ing)?|contain(s|ed|ing)?|summar(y|ize|ise)|summury|sumary|overview|analy[sz](e|is)|topics?|key\s+points?|main\s+ideas?)\b/i,
  /\bwhat\s+(is|are)\s+(this|these|the|my)\s+(about|covering)\b/i,
];

export function isOverviewQuery(question = '') {
  const text = String(question || '').replace(/\s+/g, ' ').trim();
  if (!text) return false;
  return OVERVIEW_INTENT_PATTERNS.some((pattern) => pattern.test(text));
}

export function selectOverviewChunks(chunks = [], maxChunks = 6) {
  if (!Array.isArray(chunks) || chunks.length === 0) return [];
  // Sort in reading order by (documentId, page, chunkIndex)
  const ordered = [...chunks].sort((a, b) => {
    const docCmp = String(a.metadata?.documentId ?? '').localeCompare(
      String(b.metadata?.documentId ?? ''),
    );
    if (docCmp !== 0) return docCmp;
    const pageDiff = (Number(a.metadata?.page) || 1) - (Number(b.metadata?.page) || 1);
    if (pageDiff !== 0) return pageDiff;
    return (Number(a.metadata?.chunkIndex) || 0) - (Number(b.metadata?.chunkIndex) || 0);
  });

  if (ordered.length <= maxChunks) return ordered;

  // Pick evenly across the ordered chunks so start, middle, and end pages are represented
  const picked = [];
  for (let i = 0; i < maxChunks; i += 1) {
    const idx = Math.floor((i * (ordered.length - 1)) / Math.max(1, maxChunks - 1));
    picked.push(ordered[idx]);
  }
  return picked;
}

export function normalizeQuestion(question = '') {
  return String(question)
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[?.!,;:]+$/g, '')
    .trim();
}

export function hashNormalizedQuestion(normalized) {
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function normalizeScope(scope) {
  if (!scope || scope.type === 'all') {
    return { type: 'all' };
  }
  if (scope.type === 'subject' && scope.subjectId) {
    return { type: 'subject', subjectId: String(scope.subjectId) };
  }
  if (scope.type === 'document' && scope.documentId) {
    return { type: 'document', documentId: String(scope.documentId) };
  }
  return { type: 'all' };
}

export function buildScopeHash(scope) {
  const normalized = normalizeScope(scope);
  if (normalized.type === 'subject') {
    return `subject:${normalized.subjectId}`;
  }
  if (normalized.type === 'document') {
    return `document:${normalized.documentId}`;
  }
  return 'all';
}

function buildExcerpt(text = '', maxLen = 240) {
  const compact = String(text).replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLen) return compact;
  const sliced = compact.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced).trim()}...`;
}

export function buildCitations(chunks = []) {
  // Citations are ALWAYS constructed server-side from ChromaDB metadata, never from model prose
  return chunks.map((chunk) => ({
    documentId: String(chunk.metadata?.documentId ?? ''),
    documentName: String(chunk.metadata?.documentName ?? 'Document'),
    page: Math.max(1, Number(chunk.metadata?.page) || 1),
    chunkIndex: Math.max(0, Number(chunk.metadata?.chunkIndex) || 0),
    score: Number(Math.max(0, Math.min(1, Number(chunk.score) || 0)).toFixed(4)),
    excerpt: buildExcerpt(chunk.text),
  }));
}

export async function bumpUserRagDocVersion(userId) {
  const db = mongoose.connection?.db;
  if (!db || !mongoose.Types.ObjectId.isValid(userId)) {
    return false;
  }
  const result = await db
    .collection('users')
    .updateOne({ _id: new mongoose.Types.ObjectId(userId) }, { $inc: { ragDocVersion: 1 } });
  return result.modifiedCount > 0;
}

export async function verifySubjectOwnership(userId, subjectId) {
  const db = mongoose.connection?.db;
  if (!db) {
    throw Errors.serviceUnavailable('Database connection is not ready.');
  }
  if (!mongoose.Types.ObjectId.isValid(subjectId) || !mongoose.Types.ObjectId.isValid(userId)) {
    throw Errors.notFound('Subject not found.');
  }
  const subject = await db.collection('subjects').findOne({
    _id: new mongoose.Types.ObjectId(subjectId),
    userId: new mongoose.Types.ObjectId(userId),
  });
  if (!subject) {
    throw Errors.notFound('Subject not found.');
  }
  return subject;
}

export async function verifyDocumentOwnership(userId, documentId) {
  if (!mongoose.Types.ObjectId.isValid(documentId) || !mongoose.Types.ObjectId.isValid(userId)) {
    throw Errors.notFound('Document not found.');
  }
  const doc = await Document.findOne({ _id: documentId, userId });
  if (!doc) {
    throw Errors.notFound('Document not found.');
  }
  return doc;
}

async function resolveChatForUser({ userId, chatId, question, scope }) {
  if (chatId) {
    const existing = await Chat.findOne({ _id: chatId, userId });
    if (!existing) {
      throw Errors.notFound('Chat not found.');
    }
    return existing;
  }

  const trimmedTitle = String(question || 'New Chat').replace(/\s+/g, ' ').trim();
  const title =
    trimmedTitle.length > 120 ? `${trimmedTitle.slice(0, 117).trim()}...` : trimmedTitle;

  return Chat.create({
    userId,
    title: title || 'New Chat',
    scope,
  });
}

function toReadableIngestionError(err) {
  if (err instanceof AppError) {
    return err.message;
  }
  return 'Failed to process this PDF document. Please try re-uploading.';
}

async function notifyDocumentEvent({ userId, doc, type, title, body }) {
  try {
    await createNotificationOnce({
      userId,
      type,
      sourceType: 'document',
      sourceId: doc._id,
      title,
      body,
      scheduledFor: doc.updatedAt instanceof Date ? doc.updatedAt : new Date(),
    });
  } catch (err) {
    logger.warn(
      { err, documentId: String(doc._id), userId: String(userId), type },
      'Failed to create document lifecycle notification',
    );
  }
}

export async function processDocumentIngestion({
  documentId,
  userId,
  subjectId,
  finalAttempt = true,
}) {
  const doc = await Document.findOne({ _id: documentId, userId });
  if (!doc) {
    logger.warn({ documentId, userId }, 'Skipping ingestion because document no longer exists');
    return null;
  }

  doc.status = 'processing';
  doc.error = null;
  await doc.save();

  try {
    const buffer = await downloadBuffer(doc.fileId);
    const { pageCount, pages } = await extractPdfPages(buffer);

    const chunks = chunkPages({
      pages,
      metadata: {
        userId: String(userId),
        subjectId: String(subjectId ?? doc.subjectId),
        documentId: String(doc._id),
        documentName: doc.name,
      },
    });

    if (chunks.length === 0) {
      throw Errors.scannedPdf(
        'This PDF appears to be scanned and contains no extractable text. Please upload a text-searchable PDF.',
      );
    }

    // Idempotency: clear any previous chunks for this document before re-inserting
    await deleteDocumentChunks({ userId: String(userId), documentId: String(doc._id) });

    const embeddings = await embedTexts(chunks.map((c) => c.text));
    await addChunks({ chunks, embeddings });

    doc.status = 'ready';
    doc.pageCount = pageCount;
    doc.chunkCount = chunks.length;
    doc.error = null;
    await doc.save();

    await bumpUserRagDocVersion(String(userId));
    await invalidateUserCaches(String(userId), ['dashboard']);

    await notifyDocumentEvent({
      userId,
      doc,
      type: NOTIFICATION_TYPES.DOCUMENT_READY,
      title: 'Notes ready for AI chat',
      body: `"${doc.name}" (${pageCount} ${pageCount === 1 ? 'page' : 'pages'}, ${chunks.length} ${chunks.length === 1 ? 'chunk' : 'chunks'}) is indexed and ready.`,
    });

    logger.info(
      { documentId: String(doc._id), userId: String(userId), pageCount, chunkCount: chunks.length },
      'Document ingestion completed',
    );
    return doc;
  } catch (err) {
    const isNonRetryable =
      err instanceof AppError && ['SCANNED_PDF_ERROR', 'INVALID_FILE'].includes(err.code);

    if (isNonRetryable || finalAttempt) {
      doc.status = 'failed';
      doc.error = toReadableIngestionError(err);
      await doc.save();

      await notifyDocumentEvent({
        userId,
        doc,
        type: NOTIFICATION_TYPES.DOCUMENT_FAILED,
        title: 'Document processing failed',
        body: `"${doc.name}": ${doc.error}`,
      });
    } else {
      // Keep status queued during retryable BullMQ backoff so UI polling continues until final attempt
      doc.status = 'queued';
      doc.error = null;
      await doc.save();
    }

    logger.error(
      { err, documentId: String(doc._id), userId: String(userId), finalAttempt, isNonRetryable },
      'Document ingestion failed',
    );

    // Do not throw for non-retryable deterministic PDF errors
    if (isNonRetryable) {
      return doc;
    }

    throw err;
  }
}

export async function deleteDocumentAssets({ userId, document }) {
  await deleteDocumentChunks({ userId: String(userId), documentId: String(document._id) });
  await deleteFile(document.fileId);
  await Promise.all([
    McqSet.deleteMany({ userId, documentId: document._id }),
    DocumentSummary.deleteMany({ userId, documentId: document._id }),
    SummaryJob.deleteMany({ userId, documentId: document._id }),
    Flashcard.deleteMany({ userId, documentId: document._id }),
    Document.deleteOne({ _id: document._id, userId }),
  ]);
  await bumpUserRagDocVersion(String(userId));
  await invalidateUserCaches(String(userId), ['dashboard']);
}

export async function answerQuestion({ user, chatId, question, scope }) {
  const userId = String(user.id ?? user._id);
  const normalizedScope = normalizeScope(scope);
  const scopeHash = buildScopeHash(normalizedScope);
  const ragDocVersion = Number.isInteger(user.ragDocVersion) ? user.ragDocVersion : 1;
  const useGeneralFallback = user.useGeneralFallback !== false;
  const answerMode = useGeneralFallback ? 'fb-on' : 'fb-off';
  const model = env.GROQ_MODEL;
  const promptVersion = env.PROMPT_VERSION;

  const normalizedQ = normalizeQuestion(question);
  const qHash = hashNormalizedQuestion(normalizedQ);
  const cacheKey = buildAnswerKey({
    userId,
    scopeHash,
    docVersion: ragDocVersion,
    normalizedQuestion: qHash,
    model,
    promptVersion,
    answerMode,
  });

  // Verify existing chat ownership up front before running vector search / LLM
  const chat = await resolveChatForUser({
    userId,
    chatId,
    question,
    scope: normalizedScope,
  });

  const cachedPayload = await getCache(cacheKey);
  if (cachedPayload && typeof cachedPayload.answer === 'string') {
    const cachedSource = ['notes', 'general', 'mixed'].includes(cachedPayload.answerSource)
      ? cachedPayload.answerSource
      : 'notes';
    const message = await Message.create({
      userId,
      chatId: chat._id,
      scope: normalizedScope,
      question,
      answer: cachedPayload.answer,
      answerSource: cachedSource,
      notesAnswer: cachedPayload.notesAnswer ?? null,
      generalAnswer: cachedPayload.generalAnswer ?? null,
      citations: cachedSource === 'general' ? [] : (cachedPayload.citations ?? []),
      insufficientContext: Boolean(cachedPayload.insufficientContext),
      cached: true,
      model: cachedPayload.model || model,
    });
    chat.updatedAt = new Date();
    await chat.save();
    return { chatId: String(chat._id), message };
  }

  const overviewQuery = isOverviewQuery(question);
  let retrievedChunks = [];
  try {
    const queryEmbedding = await embedQuery(question);
    retrievedChunks = await queryChunks({
      userId,
      scope: normalizedScope,
      queryEmbedding,
      topK: overviewQuery ? Math.max(env.RAG_TOP_K, 10) : env.RAG_TOP_K,
    });
  } catch (err) {
    if (!useGeneralFallback) {
      throw err;
    }
    logger.warn(
      { err, userId, scope: normalizedScope },
      'Vector store query failed; falling back to general AI answer',
    );
    retrievedChunks = [];
  }

  const matchingChunks = retrievedChunks.filter((chunk) => {
    const score = typeof chunk.score === 'number' ? chunk.score : 1 - (chunk.distance ?? 1);
    return score >= env.RAG_SIMILARITY_THRESHOLD;
  });

  // Broad meta-questions (e.g. "summarize this PDF", "analyze this document") naturally have low
  // embedding overlap with domain terms; fall back to ordered chunks spanning the scoped documents.
  const relevantChunks =
    matchingChunks.length > 0
      ? matchingChunks
      : overviewQuery && retrievedChunks.length > 0
        ? selectOverviewChunks(retrievedChunks, Math.max(env.RAG_TOP_K, 6))
        : [];

  let payload;

  if (relevantChunks.length === 0) {
    if (!useGeneralFallback) {
      payload = {
        answer: INSUFFICIENT_CONTEXT_MESSAGE,
        answerSource: 'notes',
        notesAnswer: null,
        generalAnswer: null,
        citations: [],
        insufficientContext: true,
        model,
      };
    } else {
      // Strictly NO document text or other user's data passed to general call
      const generalResult = await generateGeneralAnswer({ question, model });
      payload = {
        answer: generalResult.answer,
        answerSource: 'general',
        notesAnswer: null,
        generalAnswer: null,
        citations: [],
        insufficientContext: false,
        model: generalResult.model || model,
      };
    }
  } else {
    const citations = buildCitations(relevantChunks);
    const notesResult = await generateNotesAnswer({
      question,
      chunks: relevantChunks,
      model,
    });

    if (notesResult.status === 'sufficient') {
      payload = {
        answer: notesResult.answer,
        answerSource: 'notes',
        notesAnswer: null,
        generalAnswer: null,
        citations,
        insufficientContext: false,
        model: notesResult.model || model,
      };
    } else if (notesResult.status === 'insufficient') {
      if (!useGeneralFallback) {
        payload = {
          answer: INSUFFICIENT_CONTEXT_MESSAGE,
          answerSource: 'notes',
          notesAnswer: null,
          generalAnswer: null,
          citations: [],
          insufficientContext: true,
          model: notesResult.model || model,
        };
      } else {
        // At most 1 extra Groq call per question; NO document text sent
        const generalResult = await generateGeneralAnswer({ question, model });
        payload = {
          answer: generalResult.answer,
          answerSource: 'general',
          notesAnswer: null,
          generalAnswer: null,
          citations: [],
          insufficientContext: false,
          model: generalResult.model || notesResult.model || model,
        };
      }
    } else {
      // notesResult.status === 'partial'
      if (!useGeneralFallback) {
        payload = {
          answer: notesResult.answer,
          answerSource: 'notes',
          notesAnswer: null,
          generalAnswer: null,
          citations,
          insufficientContext: false,
          model: notesResult.model || model,
        };
      } else {
        // At most 1 extra Groq call per question; NO document text sent
        const generalResult = await generateGeneralAnswer({
          question,
          partialContext: true,
          model,
        });
        payload = {
          answer: `From your notes:\n${notesResult.answer}\n\nGeneral knowledge:\n${generalResult.answer}`,
          answerSource: 'mixed',
          notesAnswer: notesResult.answer,
          generalAnswer: generalResult.answer,
          citations,
          insufficientContext: false,
          model: generalResult.model || notesResult.model || model,
        };
      }
    }
  }

  const message = await Message.create({
    userId,
    chatId: chat._id,
    scope: normalizedScope,
    question,
    ...payload,
    cached: false,
  });

  chat.updatedAt = new Date();
  await chat.save();

  await setCache(cacheKey, payload, env.REDIS_CACHE_TTL_ANSWER);

  return { chatId: String(chat._id), message };
}
