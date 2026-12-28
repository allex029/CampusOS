import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Document } from '../models/Document.js';
import { DocumentSummary } from '../models/DocumentSummary.js';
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
import { addChunks, deleteDocumentChunks, queryChunks } from './chroma.service.js';
import { generateAnswer } from './groq.service.js';
import { createNotificationOnce } from './notification.service.js';

export const INSUFFICIENT_CONTEXT_MESSAGE =
  'I could not find enough relevant information in your uploaded documents to answer this question. Try uploading relevant notes or broadening your search scope.';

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
    const message = await Message.create({
      userId,
      chatId: chat._id,
      scope: normalizedScope,
      question,
      answer: cachedPayload.answer,
      citations: cachedPayload.citations ?? [],
      insufficientContext: Boolean(cachedPayload.insufficientContext),
      cached: true,
      model: cachedPayload.model || model,
    });
    chat.updatedAt = new Date();
    await chat.save();
    return { chatId: String(chat._id), message };
  }

  const queryEmbedding = await embedQuery(question);
  const retrievedChunks = await queryChunks({
    userId,
    scope: normalizedScope,
    queryEmbedding,
    topK: env.RAG_TOP_K,
  });

  const relevantChunks = retrievedChunks.filter((chunk) => {
    const score = typeof chunk.score === 'number' ? chunk.score : 1 - (chunk.distance ?? 1);
    return score >= env.RAG_SIMILARITY_THRESHOLD;
  });

  if (relevantChunks.length === 0) {
    const payload = {
      answer: INSUFFICIENT_CONTEXT_MESSAGE,
      citations: [],
      insufficientContext: true,
      model,
    };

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

  const citations = buildCitations(relevantChunks);
  const llmResult = await generateAnswer({
    question,
    chunks: relevantChunks,
    model,
  });

  const payload = {
    answer: llmResult.answer,
    citations,
    insufficientContext: false,
    model: llmResult.model || model,
  };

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
