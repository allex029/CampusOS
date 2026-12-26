import { Document } from '../models/Document.js';
import { logger } from '../config/logger.js';
import { Errors } from '../utils/AppError.js';
import { parsePagination, sendPaginated } from '../utils/pagination.js';
import { invalidateUserCaches } from '../services/cache.service.js';
import { deleteFile, uploadBuffer } from '../services/gridfs.service.js';
import { enqueueDocumentIngestion } from '../services/reminder.service.js';
import {
  bumpUserRagDocVersion,
  deleteDocumentAssets,
  verifySubjectOwnership,
} from '../services/rag.service.js';

export async function uploadDocument(req, res, next) {
  let uploadedFileId = null;
  let createdDocId = null;
  try {
    const userId = String(req.user.id ?? req.user._id);
    const { subjectId } = req.body;

    await verifySubjectOwnership(userId, subjectId);

    const filename = req.file.sanitizedName;
    const checksum = req.file.checksum;

    const { fileId } = await uploadBuffer({
      buffer: req.file.buffer,
      filename,
      contentType: 'application/pdf',
      metadata: {
        userId,
        subjectId: String(subjectId),
        checksum,
      },
    });
    uploadedFileId = fileId;

    const doc = await Document.create({
      userId,
      subjectId,
      fileId,
      name: filename,
      sizeBytes: req.file.buffer.length,
      mimeType: 'application/pdf',
      status: 'queued',
      checksum,
    });
    createdDocId = doc._id;

    let job = null;
    try {
      job = await enqueueDocumentIngestion({
        documentId: String(doc._id),
        userId,
        subjectId: String(subjectId),
      });
    } catch (queueErr) {
      logger.error(
        { err: queueErr, documentId: String(doc._id), userId },
        'Failed to enqueue document ingestion job',
      );
    }

    if (!job) {
      doc.status = 'failed';
      doc.error = 'Failed to queue document for processing. Please try again.';
      await doc.save();
      throw Errors.serviceUnavailable('Document ingestion queue is temporarily unavailable.');
    }

    await bumpUserRagDocVersion(userId);
    await invalidateUserCaches(userId, ['dashboard']);

    return res.status(202).json({ data: doc.toJSON() });
  } catch (err) {
    if (uploadedFileId && !createdDocId) {
      await deleteFile(uploadedFileId).catch(() => {});
    }
    return next(err);
  }
}

export async function listDocuments(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const queryParams = req.validatedQuery ?? req.query;
    const { page, limit, skip, sort } = parsePagination(queryParams, {
      allowedSortBy: ['createdAt', 'name', 'sizeBytes', 'status'],
      defaultSortBy: 'createdAt',
      defaultSortOrder: -1,
    });

    const filter = { userId };
    if (queryParams.subjectId) filter.subjectId = queryParams.subjectId;
    if (queryParams.status) filter.status = queryParams.status;

    const [docs, total] = await Promise.all([
      Document.find(filter).sort(sort).skip(skip).limit(limit),
      Document.countDocuments(filter),
    ]);

    return sendPaginated(
      res,
      docs.map((d) => d.toJSON()),
      page,
      limit,
      total,
    );
  } catch (err) {
    return next(err);
  }
}

export async function getDocument(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const doc = await Document.findOne({ _id: req.params.id, userId });
    if (!doc) {
      throw Errors.notFound('Document not found.');
    }
    return res.status(200).json({ data: doc.toJSON() });
  } catch (err) {
    return next(err);
  }
}

export async function getDocumentStatus(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const doc = await Document.findOne({ _id: req.params.id, userId }).select(
      'status pageCount chunkCount error updatedAt',
    );
    if (!doc) {
      throw Errors.notFound('Document not found.');
    }
    return res.status(200).json({
      data: {
        id: String(doc._id),
        status: doc.status,
        pageCount: doc.pageCount,
        chunkCount: doc.chunkCount,
        error: doc.error ?? null,
        updatedAt: doc.updatedAt,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteDocument(req, res, next) {
  try {
    const userId = String(req.user.id ?? req.user._id);
    const doc = await Document.findOne({ _id: req.params.id, userId });
    if (!doc) {
      throw Errors.notFound('Document not found.');
    }

    await deleteDocumentAssets({ userId, document: doc });

    return res.status(200).json({
      data: {
        id: String(doc._id),
        deleted: true,
      },
    });
  } catch (err) {
    return next(err);
  }
}
