import crypto from 'node:crypto';
import path from 'node:path';
import multer from 'multer';
import { env } from '../config/env.js';
import { AppError, Errors } from '../utils/AppError.js';

const PDF_MAGIC_HEADER = '%PDF-';
const MAX_FILENAME_LENGTH = 255;

export function sanitizeFilename(originalName = '') {
  // Normalize Windows and POSIX separators and strip directory traversal segments
  const raw = String(originalName).replaceAll('\0', '').replaceAll('\\', '/');
  const base = path.posix.basename(raw).trim();

  // Keep only safe printable ASCII filename characters
  let cleaned = base.replace(/[^a-zA-Z0-9._ -]/g, '_').replace(/\s+/g, ' ').trim();
  // Remove leading dots to prevent hidden files or relative segments (e.g. "..", ".pdf")
  cleaned = cleaned.replace(/^\.+/, '').trim();

  if (!cleaned) {
    return 'document.pdf';
  }

  // Ensure .pdf extension (case-insensitive)
  if (!cleaned.toLowerCase().endsWith('.pdf')) {
    cleaned = `${cleaned}.pdf`;
  }

  if (cleaned.length > MAX_FILENAME_LENGTH) {
    const ext = '.pdf';
    const stem = cleaned.slice(0, MAX_FILENAME_LENGTH - ext.length).trim();
    cleaned = `${stem || 'document'}${ext}`;
  }

  return cleaned;
}

export function isPdfMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < PDF_MAGIC_HEADER.length) {
    return false;
  }
  return buffer.subarray(0, PDF_MAGIC_HEADER.length).toString('ascii') === PDF_MAGIC_HEADER;
}

function hasPdfExtension(filename = '') {
  const normalized = String(filename).replaceAll('\0', '').replaceAll('\\', '/');
  return path.posix.extname(path.posix.basename(normalized)).toLowerCase() === '.pdf';
}

const storage = multer.memoryStorage();

const multerUpload = multer({
  storage,
  limits: {
    fileSize: env.UPLOAD_MAX_BYTES,
    files: 1,
  },
  fileFilter(_req, file, cb) {
    if (!hasPdfExtension(file.originalname)) {
      return cb(Errors.unsupportedMedia('Only .pdf files are allowed.'));
    }
    if (file.mimetype !== 'application/pdf') {
      return cb(Errors.unsupportedMedia('Only application/pdf MIME type is allowed.'));
    }
    return cb(null, true);
  },
}).single('file');

export function uploadPdfMiddleware(req, res, next) {
  multerUpload(req, res, (err) => {
    if (err) {
      if (err instanceof AppError) {
        return next(err);
      }
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          const maxMb = (env.UPLOAD_MAX_BYTES / (1024 * 1024)).toFixed(1).replace(/\.0$/, '');
          return next(Errors.payloadTooLarge(`PDF exceeds maximum allowed size of ${maxMb} MB.`));
        }
        if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
          return next(Errors.invalidFile('Upload a single PDF using form field "file".'));
        }
        return next(Errors.invalidFile(`File upload failed: ${err.message}`));
      }
      return next(Errors.invalidFile('Failed to process uploaded file.'));
    }

    if (!req.file) {
      return next(Errors.invalidFile('A PDF file is required under form field "file".'));
    }

    if (!req.file.buffer || req.file.buffer.length === 0) {
      return next(Errors.invalidFile('Uploaded PDF file is empty.'));
    }

    if (req.file.buffer.length > env.UPLOAD_MAX_BYTES) {
      return next(Errors.payloadTooLarge('PDF exceeds maximum allowed file size.'));
    }

    if (!hasPdfExtension(req.file.originalname) || req.file.mimetype !== 'application/pdf') {
      return next(Errors.unsupportedMedia('Only PDF files (.pdf, application/pdf) are allowed.'));
    }

    if (!isPdfMagicBytes(req.file.buffer)) {
      return next(
        Errors.unsupportedMedia('File content is not a valid PDF (missing %PDF- signature).'),
      );
    }

    req.file.sanitizedName = sanitizeFilename(req.file.originalname);
    req.file.checksum = crypto.createHash('sha256').update(req.file.buffer).digest('hex');

    return next();
  });
}

export default uploadPdfMiddleware;
