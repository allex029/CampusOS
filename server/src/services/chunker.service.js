import { env } from '../config/env.js';

function normalizePageText(raw = '') {
  return String(raw)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function findBestBreakIndex(windowText, minIndex) {
  // Prefer sentence boundaries first
  const sentenceBoundaries = ['. ', '! ', '? ', '.\n', '!\n', '?\n'];
  let best = -1;
  for (const token of sentenceBoundaries) {
    const idx = windowText.lastIndexOf(token);
    if (idx >= minIndex && idx + token.length > best) {
      best = idx + token.length;
    }
  }
  if (best !== -1) return best;

  // Next prefer paragraph or line break
  const paragraphIdx = windowText.lastIndexOf('\n\n');
  if (paragraphIdx >= minIndex) return paragraphIdx + 2;

  const lineIdx = windowText.lastIndexOf('\n');
  if (lineIdx >= minIndex) return lineIdx + 1;

  // Finally prefer whitespace boundary
  const spaceIdx = windowText.lastIndexOf(' ');
  if (spaceIdx >= minIndex) return spaceIdx + 1;

  return -1;
}

export function chunkText(
  rawText,
  { maxChars = env.RAG_CHUNK_MAX_CHARS, overlapChars = env.RAG_CHUNK_OVERLAP_CHARS } = {},
) {
  const text = normalizePageText(rawText);
  if (!text) return [];

  const safeMax = Math.max(1, Math.floor(maxChars));
  const safeOverlap = Math.min(Math.max(0, Math.floor(overlapChars)), Math.floor(safeMax / 2));

  if (text.length <= safeMax) {
    return [text];
  }

  const chunks = [];
  let start = 0;

  while (start < text.length) {
    const remaining = text.length - start;
    if (remaining <= safeMax) {
      const tail = text.slice(start).trim();
      if (tail) chunks.push(tail);
      break;
    }

    const rawEnd = start + safeMax;
    const windowText = text.slice(start, rawEnd);
    const minBreak = Math.floor(safeMax * 0.55);
    const breakOffset = findBestBreakIndex(windowText, minBreak);
    const end = breakOffset > 0 ? start + breakOffset : rawEnd;

    const slice = text.slice(start, end).trim();
    if (slice) chunks.push(slice);

    // Guarantee forward progress even if overlap is large or whitespace causes shift
    let nextStart = Math.max(end - safeOverlap, start + 1);
    if (nextStart < text.length && nextStart > 0) {
      // Snap forward to whitespace if we landed in the middle of a word
      if (!/\s/.test(text[nextStart - 1]) && !/\s/.test(text[nextStart])) {
        const nextSpace = text.indexOf(' ', nextStart);
        if (nextSpace !== -1 && nextSpace < end) {
          nextStart = nextSpace + 1;
        }
      }
    }
    if (nextStart <= start) {
      nextStart = start + Math.max(1, safeMax - safeOverlap);
    }
    start = nextStart;
  }

  return chunks;
}

export function chunkPages({
  pages = [],
  metadata = {},
  maxChars = env.RAG_CHUNK_MAX_CHARS,
  overlapChars = env.RAG_CHUNK_OVERLAP_CHARS,
}) {
  const userId = String(metadata.userId ?? '');
  const subjectId = String(metadata.subjectId ?? '');
  const documentId = String(metadata.documentId ?? '');
  const documentName = String(metadata.documentName ?? '');

  const results = [];
  let chunkIndex = 0;

  for (const pageObj of pages) {
    const pageNumber = Number(pageObj.page);
    if (!Number.isInteger(pageNumber) || pageNumber < 1) continue;

    // Strictly chunk within this single page boundary
    const pageChunks = chunkText(pageObj.text, { maxChars, overlapChars });
    for (const chunkContent of pageChunks) {
      results.push({
        id: `${documentId}:p${pageNumber}:c${chunkIndex}`,
        text: chunkContent,
        metadata: {
          userId,
          subjectId,
          documentId,
          documentName,
          page: pageNumber,
          chunkIndex,
        },
      });
      chunkIndex += 1;
    }
  }

  return results;
}
