import { Readable } from 'node:stream';
import mongoose from 'mongoose';
import { Errors } from '../utils/AppError.js';

export const DOCUMENTS_BUCKET_NAME = 'documents';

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
