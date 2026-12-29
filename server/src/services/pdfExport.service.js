/**
 * Pure dependency-free %PDF-1.4 multi-page generator using standard Type1 Helvetica fonts.
 * Produces valid PDF bytes with word wrapping, headings, bullets, card separators,
 * page numbers, and an exact xref byte-offset table.
 */

const PAGE_WIDTH = 612; // US Letter width in points
const PAGE_HEIGHT = 792; // US Letter height in points
const MARGIN_X = 54;
const MARGIN_TOP = 56;
const MARGIN_BOTTOM = 54;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2; // 504 pt

const UNICODE_ASCII_MAP = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201A': ',',
  '\u201C': '"',
  '\u201D': '"',
  '\u2013': '-',
  '\u2014': '--',
  '\u2022': '-',
  '\u2026': '...',
  '\u00A0': ' ',
  '\u2192': '->',
  '\u2190': '<-',
  '\u2264': '<=',
  '\u2265': '>=',
  '\u00D7': 'x',
  '\u00B7': '-',
};

export function sanitizePdfText(value = '') {
  const mapped = String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('')
    .map((ch) => {
      if (Object.hasOwn(UNICODE_ASCII_MAP, ch)) return UNICODE_ASCII_MAP[ch];
      const code = ch.charCodeAt(0);
      if (code === 0x09) return ' ';
      if (code === 0x0a) return '\n';
      if (code >= 0x20 && code <= 0x7e) return ch;
      if (code >= 0xa1 && code <= 0xff) return ch; // Safe Latin-1 printable range
      return '';
    })
    .join('');
  return mapped;
}

export function escapePdfLiteral(text = '') {
  return sanitizePdfText(text)
    .replace(/\n/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function estimateCharWidth(ch, fontSize, isBold) {
  const factor = isBold ? 1.06 : 1.0;
  if ('iIl1.,:;|! '.includes(ch)) return fontSize * 0.28 * factor;
  if ('mwMW@%'.includes(ch)) return fontSize * 0.78 * factor;
  if (ch >= 'A' && ch <= 'Z') return fontSize * 0.62 * factor;
  return fontSize * 0.51 * factor;
}

function measureTextWidth(text, fontSize, isBold = false) {
  let width = 0;
  for (let i = 0; i < text.length; i += 1) {
    width += estimateCharWidth(text[i], fontSize, isBold);
  }
  return width;
}

function breakLongWord(word, maxWidth, fontSize, isBold) {
  const chunks = [];
  let current = '';
  for (const ch of word) {
    if (current && measureTextWidth(current + ch, fontSize, isBold) > maxWidth) {
      chunks.push(current);
      current = ch;
    } else {
      current += ch;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function wrapTextToLines(text, maxWidth = CONTENT_WIDTH, fontSize = 10.5, isBold = false) {
  const sanitized = sanitizePdfText(text);
  const paragraphs = sanitized.split('\n');
  const allLines = [];

  for (const para of paragraphs) {
    const trimmed = para.replace(/[ \t]+/g, ' ').trim();
    if (!trimmed) {
      allLines.push('');
      continue;
    }

    const words = trimmed.split(' ');
    let currentLine = '';

    for (const rawWord of words) {
      const candidate = currentLine ? `${currentLine} ${rawWord}` : rawWord;
      if (measureTextWidth(candidate, fontSize, isBold) <= maxWidth) {
        currentLine = candidate;
        continue;
      }

      if (currentLine) {
        allLines.push(currentLine);
      }

      if (measureTextWidth(rawWord, fontSize, isBold) > maxWidth) {
        const parts = breakLongWord(rawWord, maxWidth, fontSize, isBold);
        allLines.push(...parts.slice(0, -1));
        currentLine = parts[parts.length - 1] || '';
      } else {
        currentLine = rawWord;
      }
    }

    if (currentLine) {
      allLines.push(currentLine);
    }
  }

  return allLines.length > 0 ? allLines : [''];
}

/**
 * Generates a multi-page %PDF-1.4 document buffer from structured sections.
 * Supported block types: heading, paragraph, bullet, meta, divider, spacer, card.
 */
export function buildPdfDocument({ title = 'CampusOS Export', subtitle = '', metadata = [], sections = [] } = {}) {
  const pages = [];
  let ops = [];
  let cursorY = PAGE_HEIGHT - MARGIN_TOP;

  function startNewPage() {
    if (ops.length > 0) {
      pages.push(ops);
    }
    ops = [];
    cursorY = PAGE_HEIGHT - MARGIN_TOP;
  }

  function ensureSpace(heightNeeded) {
    if (cursorY - heightNeeded < MARGIN_BOTTOM) {
      startNewPage();
    }
  }

  function drawLine({ text, x = MARGIN_X, y, font = 'F1', size = 10.5, r = 0.12, g = 0.16, b = 0.23 }) {
    ops.push(`${r.toFixed(2)} ${g.toFixed(2)} ${b.toFixed(2)} rg`);
    ops.push(`BT /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfLiteral(text)}) Tj ET`);
  }

  function drawHorizontalRule(y, r = 0.8, g = 0.84, b = 0.9, width = 0.75) {
    ops.push(`${r.toFixed(2)} ${g.toFixed(2)} ${b.toFixed(2)} RG`);
    ops.push(`${width.toFixed(2)} w`);
    ops.push(`${MARGIN_X} ${y.toFixed(2)} m ${PAGE_WIDTH - MARGIN_X} ${y.toFixed(2)} l S`);
  }

  function writeWrappedBlock({
    text,
    font = 'F1',
    size = 10.5,
    lineHeight = 15,
    x = MARGIN_X,
    maxWidth = CONTENT_WIDTH,
    r = 0.12,
    g = 0.16,
    b = 0.23,
    prefixFirst = '',
    spaceAfter = 6,
  }) {
    const isBold = font === 'F2';
    const lines = wrapTextToLines(text, maxWidth, size, isBold);
    for (let i = 0; i < lines.length; i += 1) {
      ensureSpace(lineHeight);
      const lineText = lines[i];
      if (i === 0 && prefixFirst) {
        drawLine({ text: prefixFirst, x: MARGIN_X, y: cursorY, font: 'F2', size, r: 0.23, g: 0.51, b: 0.96 });
      }
      if (lineText) {
        drawLine({ text: lineText, x, y: cursorY, font, size, r, g, b });
      }
      cursorY -= lineHeight;
    }
    cursorY -= spaceAfter;
  }

  // Header band
  writeWrappedBlock({
    text: title,
    font: 'F2',
    size: 18,
    lineHeight: 23,
    r: 0.08,
    g: 0.12,
    b: 0.24,
    spaceAfter: 2,
  });

  if (subtitle) {
    writeWrappedBlock({
      text: subtitle,
      font: 'F1',
      size: 11,
      lineHeight: 15,
      r: 0.35,
      g: 0.42,
      b: 0.53,
      spaceAfter: 4,
    });
  }

  if (Array.isArray(metadata) && metadata.length > 0) {
    for (const line of metadata) {
      writeWrappedBlock({
        text: line,
        font: 'F1',
        size: 9.2,
        lineHeight: 13,
        r: 0.4,
        g: 0.46,
        b: 0.55,
        spaceAfter: 1,
      });
    }
  }

  cursorY -= 4;
  drawHorizontalRule(cursorY, 0.23, 0.51, 0.96, 1.2);
  cursorY -= 16;

  // Body sections
  for (const block of sections) {
    if (!block) continue;
    if (block.type === 'heading') {
      ensureSpace(28);
      writeWrappedBlock({
        text: block.text,
        font: 'F2',
        size: 13,
        lineHeight: 18,
        r: 0.1,
        g: 0.2,
        b: 0.42,
        spaceAfter: 4,
      });
    } else if (block.type === 'paragraph') {
      writeWrappedBlock({
        text: block.text,
        font: 'F1',
        size: 10.5,
        lineHeight: 15,
        spaceAfter: 8,
      });
    } else if (block.type === 'bullet') {
      writeWrappedBlock({
        text: block.text,
        font: 'F1',
        size: 10,
        lineHeight: 14.5,
        x: MARGIN_X + 14,
        maxWidth: CONTENT_WIDTH - 14,
        prefixFirst: '-',
        spaceAfter: 4,
      });
    } else if (block.type === 'meta') {
      writeWrappedBlock({
        text: block.text,
        font: 'F1',
        size: 9,
        lineHeight: 12.5,
        r: 0.42,
        g: 0.48,
        b: 0.58,
        spaceAfter: 3,
      });
    } else if (block.type === 'divider') {
      ensureSpace(14);
      drawHorizontalRule(cursorY + 4, 0.85, 0.88, 0.93, 0.6);
      cursorY -= 10;
    } else if (block.type === 'spacer') {
      cursorY -= block.height ?? 10;
    } else if (block.type === 'card') {
      const qLines = wrapTextToLines(block.front || '', CONTENT_WIDTH - 24, 10.5, true);
      const aLines = wrapTextToLines(block.back || '', CONTENT_WIDTH - 24, 10, false);
      const boxHeight = 20 + qLines.length * 14 + 8 + aLines.length * 13.5 + 12;
      ensureSpace(Math.min(boxHeight, PAGE_HEIGHT - MARGIN_TOP - MARGIN_BOTTOM));

      const topY = cursorY + 4;
      const clampedHeight = Math.min(boxHeight, cursorY - MARGIN_BOTTOM + 4);
      ops.push('0.96 0.97 0.99 rg');
      ops.push('0.80 0.85 0.92 RG 0.6 w');
      ops.push(`${MARGIN_X} ${(topY - clampedHeight).toFixed(2)} ${CONTENT_WIDTH} ${clampedHeight.toFixed(2)} re B`);

      cursorY -= 11;
      if (block.label) {
        drawLine({ text: block.label, x: MARGIN_X + 12, y: cursorY, font: 'F2', size: 8.5, r: 0.23, g: 0.51, b: 0.96 });
        cursorY -= 13;
      }

      for (const line of qLines) {
        ensureSpace(14);
        if (line) drawLine({ text: line, x: MARGIN_X + 12, y: cursorY, font: 'F2', size: 10.5, r: 0.08, g: 0.12, b: 0.22 });
        cursorY -= 14;
      }
      cursorY -= 4;
      for (const line of aLines) {
        ensureSpace(14);
        if (line) drawLine({ text: line, x: MARGIN_X + 12, y: cursorY, font: 'F1', size: 10, r: 0.22, g: 0.27, b: 0.36 });
        cursorY -= 13.5;
      }
      cursorY -= 16;
    }
  }

  if (ops.length > 0 || pages.length === 0) {
    pages.push(ops);
  }

  // Add footer page numbers to every page
  const totalPages = pages.length;
  for (let i = 0; i < totalPages; i += 1) {
    const pageOps = pages[i];
    const footerY = 30;
    pageOps.push('0.86 0.89 0.94 RG 0.5 w');
    pageOps.push(`${MARGIN_X} ${footerY + 12} m ${PAGE_WIDTH - MARGIN_X} ${footerY + 12} l S`);
    pageOps.push('0.45 0.51 0.60 rg');
    pageOps.push(`BT /F1 8.5 Tf 1 0 0 1 ${MARGIN_X} ${footerY} Tm (${escapePdfLiteral('CampusOS Study Export')}) Tj ET`);
    const pageNumText = `Page ${i + 1} of ${totalPages}`;
    const numWidth = measureTextWidth(pageNumText, 8.5, false);
    pageOps.push(
      `BT /F1 8.5 Tf 1 0 0 1 ${(PAGE_WIDTH - MARGIN_X - numWidth).toFixed(2)} ${footerY} Tm (${escapePdfLiteral(pageNumText)}) Tj ET`,
    );
  }

  // Assemble PDF objects with exact byte offsets
  const objects = [];
  const addObject = (body) => {
    objects.push(body);
    return objects.length; // 1-indexed PDF object ID
  };

  const catalogId = addObject(''); // placeholder #1
  const pagesId = addObject(''); // placeholder #2
  const fontRegularId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontBoldId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const pageIds = [];
  for (const pageOps of pages) {
    const stream = pageOps.join('\n');
    const streamLen = Buffer.byteLength(stream, 'latin1');
    const contentId = addObject(`<< /Length ${streamLen} >>\nstream\n${stream}\nendstream`);
    const pageId = addObject(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const chunks = [];
  const header = '%PDF-1.4\n';
  chunks.push(Buffer.from(header, 'latin1'));
  let byteOffset = Buffer.byteLength(header, 'latin1');

  const offsets = [0];
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(byteOffset);
    const entry = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    const buf = Buffer.from(entry, 'latin1');
    chunks.push(buf);
    byteOffset += buf.length;
  }

  const xrefOffset = byteOffset;
  const xrefLines = [`xref`, `0 ${objects.length + 1}`, `0000000000 65535 f `];
  for (let i = 1; i <= objects.length; i += 1) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n `);
  }

  const trailer = [
    ...xrefLines,
    'trailer',
    `<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>`,
    'startxref',
    String(xrefOffset),
    '%%EOF\n',
  ].join('\n');

  chunks.push(Buffer.from(trailer, 'latin1'));
  return Buffer.concat(chunks);
}

export function buildSummaryPdfBuffer(summaryDoc) {
  const pagesCovered =
    summaryDoc.pagesCovered ||
    (summaryDoc.startPage === summaryDoc.endPage
      ? `Page ${summaryDoc.startPage}`
      : `Pages ${summaryDoc.startPage}-${summaryDoc.endPage}`);

  const metadata = [
    `Pages Covered: ${pagesCovered}`,
    `Scope: ${summaryDoc.scope === 'range' ? 'Page range' : 'Whole document'}`,
    summaryDoc.model ? `Model: ${summaryDoc.model}` : null,
    summaryDoc.createdAt ? `Generated: ${new Date(summaryDoc.createdAt).toISOString().slice(0, 10)}` : null,
  ].filter(Boolean);

  const sections = [
    { type: 'heading', text: 'Summary' },
    { type: 'paragraph', text: summaryDoc.summary || '' },
  ];

  if (Array.isArray(summaryDoc.keyPoints) && summaryDoc.keyPoints.length > 0) {
    sections.push({ type: 'spacer', height: 6 });
    sections.push({ type: 'heading', text: 'Key Points' });
    for (const pt of summaryDoc.keyPoints) {
      sections.push({ type: 'bullet', text: pt });
    }
  }

  if (Array.isArray(summaryDoc.textlessPages) && summaryDoc.textlessPages.length > 0) {
    sections.push({ type: 'spacer', height: 8 });
    sections.push({
      type: 'meta',
      text: `Note: Pages without extractable text (not summarized): ${summaryDoc.textlessPages.join(', ')}`,
    });
  }

  return buildPdfDocument({
    title: summaryDoc.documentName || 'Document Summary',
    subtitle: 'CampusOS Study Summary',
    metadata,
    sections,
  });
}

export function buildFlashcardsPdfBuffer(cards = [], { filterLabel = 'All Flashcards' } = {}) {
  const metadata = [
    `Deck: ${filterLabel}`,
    `Total Cards: ${cards.length}`,
    `Exported: ${new Date().toISOString().slice(0, 10)}`,
  ];

  const sections = [];
  if (cards.length === 0) {
    sections.push({ type: 'paragraph', text: 'No flashcards matched this export filter.' });
  } else {
    for (let i = 0; i < cards.length; i += 1) {
      const card = cards[i];
      sections.push({
        type: 'card',
        label: `CARD ${i + 1}  |  ${card.documentName || 'Notes'}  |  Page ${card.page || 1}`,
        front: `Q: ${card.front || ''}`,
        back: `A: ${card.back || ''}`,
      });
    }
  }

  return buildPdfDocument({
    title: 'Flashcards Study Deck',
    subtitle: 'CampusOS Printable Flashcards',
    metadata,
    sections,
  });
}

export function toSafeDownloadFilename(name, extension) {
  const stem = String(name || 'export')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return `${stem || 'campusos_export'}.${extension.replace(/^\./, '')}`;
}
