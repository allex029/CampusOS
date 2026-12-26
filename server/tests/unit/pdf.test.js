import { describe, it, expect } from 'vitest';
import { extractPdfPages } from '../../src/services/pdf.service.js';
import { isPdfMagicBytes, sanitizeFilename } from '../../src/middleware/upload.js';

function escapePdfString(str) {
  return String(str).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildTextPdf(pageTexts) {
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = addObj(''); // placeholder 1
  const pagesId = addObj(''); // placeholder 2
  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

  const pageIds = [];
  for (const text of pageTexts) {
    const streamContent = text
      ? `BT /F1 12 Tf 72 720 Td (${escapePdfString(text)}) Tj ET`
      : 'BT /F1 12 Tf 72 720 Td () Tj ET';
    const contentId = addObj(
      `<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream`,
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const chunks = [];
  let offset = 0;
  const push = (str) => {
    const buf = Buffer.from(str, 'utf8');
    chunks.push(buf);
    offset += buf.length;
  };

  push('%PDF-1.4\n');
  const offsets = [0];
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(offset);
    push(`${i + 1} 0 obj\n${objects[i]}\nendobj\n`);
  }

  const xrefOffset = offset;
  push(`xref\n0 ${objects.length + 1}\n`);
  push('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i += 1) {
    push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  push(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  return Buffer.concat(chunks);
}

describe('PDF extraction service', () => {
  it('extracts text page-by-page from a multi-page PDF', async () => {
    const pdf = buildTextPdf([
      'Page one introduces Operating Systems processes and thread scheduling.',
      'Page two explains virtual memory paging and TLB hit ratios.',
    ]);

    const result = await extractPdfPages(pdf);
    expect(result.pageCount).toBe(2);
    expect(result.pages).toHaveLength(2);
    expect(result.pages[0].page).toBe(1);
    expect(result.pages[0].text).toContain('Operating Systems processes');
    expect(result.pages[1].page).toBe(2);
    expect(result.pages[1].text).toContain('virtual memory paging');
    expect(result.totalChars).toBeGreaterThan(20);
  });

  it('rejects scanned/empty PDFs with SCANNED_PDF_ERROR (422)', async () => {
    const scannedPdf = buildTextPdf(['', '   ']);

    await expect(extractPdfPages(scannedPdf)).rejects.toMatchObject({
      statusCode: 422,
      code: 'SCANNED_PDF_ERROR',
    });
  });

  it('rejects corrupt PDF bytes with INVALID_FILE (400)', async () => {
    const corrupt = Buffer.from('%PDF-1.4\nnot a real pdf structure');

    await expect(extractPdfPages(corrupt)).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_FILE',
    });
  });
});

describe('Upload filename sanitization and PDF magic bytes', () => {
  it('validates %PDF- magic bytes strictly', () => {
    expect(isPdfMagicBytes(Buffer.from('%PDF-1.7\n'))).toBe(true);
    expect(isPdfMagicBytes(Buffer.from('%PDF'))).toBe(false);
    expect(isPdfMagicBytes(Buffer.from('PNG\r\n'))).toBe(false);
    expect(isPdfMagicBytes(Buffer.alloc(0))).toBe(false);
  });

  it('strips path traversal and unsafe characters from filenames', () => {
    expect(sanitizeFilename('../../etc/passwd.pdf')).toBe('passwd.pdf');
    expect(sanitizeFilename('..\\..\\notes\\OS Unit 1 (Final)!.pdf')).toBe(
      'OS Unit 1 _Final__.pdf',
    );
    expect(sanitizeFilename('   .hidden.pdf')).toBe('hidden.pdf');
    expect(sanitizeFilename('notes')).toBe('notes.pdf');
    expect(sanitizeFilename('')).toBe('document.pdf');
    const longName = `${'a'.repeat(300)}.pdf`;
    const sanitized = sanitizeFilename(longName);
    expect(sanitized.length).toBeLessThanOrEqual(255);
    expect(sanitized.endsWith('.pdf')).toBe(true);
  });
});
