import { Readable } from 'node:stream';
import mongoose from 'mongoose';
import { Errors } from '../utils/AppError.js';

export const DOCUMENTS_BUCKET_NAME = 'documents';
// Single source of truth for every GridFS bucket the application writes to (documents & past papers share 'documents').
export const GRIDFS_BUCKETS = Object.freeze([DOCUMENTS_BUCKET_NAME]);

function getBucket() {
  const db = mongoose.connection?.db;
  if (!db) {
    throw Errors.serviceUnavailable('Database connection is not ready for GridFS operations.');
  }
  return new mongoose.mongo.GridFSBucket(db, { bucketName: DOCUMENTS_BUCKET_NAME });
}

function toObjectId(fileId) {
  if (fileId instanceof mongoose.Types.ObjectId) {
    return fileId;
  }
  if (!mongoose.Types.ObjectId.isValid(fileId)) {
    throw Errors.badRequest('Invalid GridFS file identifier.');
  }
  return new mongoose.Types.ObjectId(fileId);
}

export async function uploadBuffer({
  buffer,
  filename,
  metadata = {},
  contentType = 'application/pdf',
}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw Errors.invalidFile('Cannot store an empty buffer in GridFS.');
  }

  const bucket = getBucket();

  return new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(filename, {
      metadata: {
        ...metadata,
        contentType,
      },
    });

    uploadStream.on('error', (err) => reject(err));
    uploadStream.on('finish', () => {
      resolve({
        fileId: uploadStream.id,
        length: buffer.length,
      });
    });

    Readable.from(buffer).pipe(uploadStream);
  });
}

export async function downloadBuffer(fileId) {
  const bucket = getBucket();
  const oid = toObjectId(fileId);

  return new Promise((resolve, reject) => {
    const chunks = [];
    const downloadStream = bucket.openDownloadStream(oid);

    downloadStream.on('data', (chunk) => chunks.push(chunk));
    downloadStream.on('error', (err) => {
      if (err?.code === 'ENOENT' || /FileNotFound/i.test(err?.message || '')) {
        return reject(Errors.notFound('Stored PDF file was not found.'));
      }
      return reject(err);
    });
    downloadStream.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

export async function deleteFile(fileId) {
  const bucket = getBucket();
  const oid = toObjectId(fileId);

  try {
    await bucket.delete(oid);
    return true;
  } catch (err) {
    if (err?.code === 'ENOENT' || /FileNotFound/i.test(err?.message || '')) {
      return false;
    }
    throw err;
  }
}

/**
 * Aggregates file count and total byte length across every configured GridFS bucket.
 * Always derives collection names from GRIDFS_BUCKETS so admin metrics never drift from uploads.
 */
export async function getGridFsStorageStats() {
  const db = mongoose.connection?.db;
  if (!db || typeof db.collection !== 'function') {
    return { storageBytes: 0, fileCount: 0, buckets: {} };
  }

  let storageBytes = 0;
  let fileCount = 0;
  const buckets = {};

  for (const bucketName of GRIDFS_BUCKETS) {
    const collectionName = `${bucketName}.files`;
    const collection = db.collection(collectionName);
    if (!collection || typeof collection.aggregate !== 'function') {
      buckets[bucketName] = { storageBytes: 0, fileCount: 0 };
      continue;
    }

    const rows = await collection
      .aggregate([
        {
          $group: {
            _id: null,
            totalBytes: { $sum: { $ifNull: ['$length', 0] } },
            fileCount: { $sum: 1 },
          },
        },
      ])
      .toArray();

    const first = rows?.[0];
    const bBytes = Number(first?.totalBytes) || 0;
    const bCount = Number(first?.fileCount) || 0;
    storageBytes += bBytes;
    fileCount += bCount;
    buckets[bucketName] = { storageBytes: bBytes, fileCount: bCount };
  }

  return { storageBytes, fileCount, buckets };
}
