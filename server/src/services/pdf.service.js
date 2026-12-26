import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { AppError, Errors } from '../utils/AppError.js';

const require = createRequire(import.meta.url);
const pdfjsRoot = path.dirname(require.resolve('pdfjs-dist/package.json'));
const STANDARD_FONT_DATA_URL = pathToFileURL(path.join(pdfjsRoot, 'standard_fonts') + path.sep).href;
const CMAP_URL = pathToFileURL(path.join(pdfjsRoot, 'cmaps') + path.sep).href;

export const MIN_EXTRACTED_CHARS = 20;

function extractPageTextFromItems(items = []) {
  const parts = [];
  for (const item of items) {
    if (!item || typeof item.str !== 'string') continue;
    const str = item.str;
    if (str.length > 0) {
      parts.push(str);
    }
    if (item.hasEOL) {
      parts.push('\n');
    } else if (str.length > 0 && !str.endsWith(' ')) {
      parts.push(' ');
    }
  }
  return parts
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractPdfPages(buffer, options = {}) {
  const minChars = options.minChars ?? MIN_EXTRACTED_CHARS;

  if (!buffer || buffer.length === 0) {
    throw Errors.invalidFile('PDF buffer is empty.');
  }

  // pdfjs-dist requires a plain Uint8Array rather than a Node.js Buffer subclass
  const data = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);

  let loadingTask = null;
  let pdfDoc = null;
  try {
    loadingTask = pdfjsLib.getDocument({
      data,
      disableFontFace: true,
      useSystemFonts: true,
      isEvalSupported: false,
      standardFontDataUrl: STANDARD_FONT_DATA_URL,
      cMapUrl: CMAP_URL,
      cMapPacked: true,
      verbosity: 0,
    });

    pdfDoc = await loadingTask.promise;
    const pageCount = pdfDoc.numPages;

    if (!pageCount || pageCount < 1) {
      throw Errors.invalidFile('PDF document contains no pages.');
    }

    const pages = [];
    let totalMeaningfulChars = 0;

    for (let pageNum = 1; pageNum <= pageCount; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      try {
        const textContent = await page.getTextContent();
        const text = extractPageTextFromItems(textContent?.items);
        totalMeaningfulChars += text.replace(/\s+/g, '').length;
        pages.push({ page: pageNum, text });
      } finally {
        page.cleanup();
      }
    }

    if (totalMeaningfulChars < minChars) {
      throw Errors.scannedPdf(
        'This PDF appears to be scanned and contains no extractable text. Please upload a text-searchable PDF.',
      );
    }

    return {
      pageCount,
      pages,
      totalChars: totalMeaningfulChars,
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    const name = err?.name || '';
    const message = err?.message || '';
    if (name === 'PasswordException' || /password/i.test(message)) {
      throw Errors.invalidFile('Password-protected PDFs are not supported.');
    }
    if (
      name === 'InvalidPDFException' ||
      name === 'FormatError' ||
      /invalid pdf|bad xref|corrupt/i.test(message)
    ) {
      throw Errors.invalidFile('The uploaded file is not a valid or readable PDF document.');
    }
    throw err;
  } finally {
    if (pdfDoc && typeof pdfDoc.cleanup === 'function') {
      await pdfDoc.cleanup().catch(() => {});
    }
    if (loadingTask && typeof loadingTask.destroy === 'function') {
      await loadingTask.destroy().catch(() => {});
    }
  }
}
