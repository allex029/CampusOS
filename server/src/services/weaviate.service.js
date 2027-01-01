import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { Errors } from '../utils/AppError.js';

const ADD_BATCH_SIZE = 100;
const REQUEST_TIMEOUT_MS = 15000;
const HEALTH_TIMEOUT_MS = 3000;

let schemaEnsuredFor = null;

export function getWeaviateBaseUrl(weaviateUrl = env.WEAVIATE_URL) {
  const raw = String(weaviateUrl || '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  return `https://${raw}`;
}

export function buildWeaviateAuthHeaders(apiKey = env.WEAVIATE_API_KEY) {
  const token = String(apiKey || '').trim();
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export function normalizeWeaviateClassName(name = env.WEAVIATE_COLLECTION) {
  const cleaned = String(name || 'CampusOSChunk')
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, '_');
  if (!cleaned) return 'CampusOSChunk';
  const first = cleaned[0];
  if (/[A-Z]/.test(first)) return cleaned;
  if (/[a-z]/.test(first)) return first.toUpperCase() + cleaned.slice(1);
  return `C_${cleaned}`;
}

export function toDeterministicUuid(input) {
  const hex = crypto.createHash('sha256').update(String(input)).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    `${((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

export function buildWeaviateWhereFilter({ userId, scope }) {
  if (!userId) {
    throw Errors.badRequest('userId is required for vector search isolation.');
  }
  const userClause = {
    path: ['userId'],
    operator: 'Equal',
    valueText: String(userId),
  };

  if (scope?.type === 'subject' && scope.subjectId) {
    return {
      operator: 'And',
      operands: [
        userClause,
        {
          path: ['subjectId'],
          operator: 'Equal',
          valueText: String(scope.subjectId),
        },
      ],
    };
  }

  if (scope?.type === 'document' && scope.documentId) {
    return {
      operator: 'And',
      operands: [
        userClause,
        {
          path: ['documentId'],
          operator: 'Equal',
          valueText: String(scope.documentId),
        },
      ],
    };
  }

  return userClause;
}

async function weaviateRequest(path, { method = 'GET', body, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const baseUrl = getWeaviateBaseUrl();
  if (!baseUrl) {
    throw new Error('WEAVIATE_URL is not configured.');
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(`${baseUrl}${path}`, {
      method,
      headers: buildWeaviateAuthHeaders(),
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const text = await resp.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    if (!resp.ok) {
      const detail = json?.error?.[0]?.message || json?.message || text || resp.statusText;
      throw new Error(`Weaviate HTTP ${resp.status}: ${detail}`);
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

export async function ensureWeaviateCollection() {
  const className = normalizeWeaviateClassName();
  const baseUrl = getWeaviateBaseUrl();
  const cacheKey = `${baseUrl}::${className}`;
  if (schemaEnsuredFor === cacheKey) {
    return className;
  }

  try {
    await weaviateRequest(`/v1/schema/${encodeURIComponent(className)}`);
    schemaEnsuredFor = cacheKey;
    return className;
  } catch (err) {
    if (!String(err?.message || '').includes('HTTP 404')) {
      throw err;
    }
  }

  await weaviateRequest('/v1/schema', {
    method: 'POST',
    body: {
      class: className,
      description: 'CampusOS PDF note chunks with strict per-user isolation',
      vectorizer: 'none',
      vectorIndexConfig: {
        distance: 'cosine',
      },
      properties: [
        { name: 'chunkId', dataType: ['text'], tokenization: 'field', indexFilterable: true },
        { name: 'text', dataType: ['text'], indexSearchable: true },
        { name: 'userId', dataType: ['text'], tokenization: 'field', indexFilterable: true },
        { name: 'subjectId', dataType: ['text'], tokenization: 'field', indexFilterable: true },
        { name: 'documentId', dataType: ['text'], tokenization: 'field', indexFilterable: true },
        { name: 'documentName', dataType: ['text'], indexFilterable: true },
        { name: 'page', dataType: ['int'], indexFilterable: true },
        { name: 'chunkIndex', dataType: ['int'], indexFilterable: true },
      ],
    },
  });

  schemaEnsuredFor = cacheKey;
  return className;
}

export function resetWeaviateSchemaCache() {
  schemaEnsuredFor = null;
}

export async function addChunksWeaviate({ chunks, embeddings }) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return 0;
  }
  if (!Array.isArray(embeddings) || embeddings.length !== chunks.length) {
    throw new Error('Chunks and embeddings length mismatch.');
  }

  const className = await ensureWeaviateCollection();

  for (let i = 0; i < chunks.length; i += ADD_BATCH_SIZE) {
    const batchChunks = chunks.slice(i, i + ADD_BATCH_SIZE);
    const batchEmbeddings = embeddings.slice(i, i + ADD_BATCH_SIZE);
    const objects = batchChunks.map((chunk, idx) => ({
      class: className,
      id: toDeterministicUuid(chunk.id),
      vector: batchEmbeddings[idx],
      properties: {
        chunkId: String(chunk.id),
        text: String(chunk.text ?? ''),
        userId: String(chunk.metadata?.userId ?? ''),
        subjectId: String(chunk.metadata?.subjectId ?? ''),
        documentId: String(chunk.metadata?.documentId ?? ''),
        documentName: String(chunk.metadata?.documentName ?? 'Document'),
        page: Math.max(1, Number(chunk.metadata?.page) || 1),
        chunkIndex: Math.max(0, Number(chunk.metadata?.chunkIndex) || 0),
      },
    }));

    const result = await weaviateRequest('/v1/batch/objects', {
      method: 'POST',
      body: { objects },
    });

    const failed = Array.isArray(result)
      ? result.filter((item) => item?.result?.errors?.error?.length > 0)
      : [];
    if (failed.length > 0) {
      const msg = failed[0].result.errors.error.map((e) => e.message).join('; ');
      throw new Error(`Weaviate batch upsert failed: ${msg}`);
    }
  }

  return chunks.length;
}

export async function queryChunksWeaviate({ userId, scope, queryEmbedding, topK = env.RAG_TOP_K }) {
  const className = await ensureWeaviateCollection();
  const where = buildWeaviateWhereFilter({ userId, scope });
  const limit = Math.max(1, Math.min(100, Number(topK) || env.RAG_TOP_K));
  const vectorLiteral = JSON.stringify(queryEmbedding);
  const whereLiteral = JSON.stringify(where).replace(/"([^"]+)":/g, '$1:');

  const graphql = `{
    Get {
      ${className}(
        nearVector: { vector: ${vectorLiteral} }
        where: ${whereLiteral}
        limit: ${limit}
      ) {
        chunkId
        text
        userId
        subjectId
        documentId
        documentName
        page
        chunkIndex
        _additional {
          id
          distance
        }
      }
    }
  }`;

  const data = await weaviateRequest('/v1/graphql', {
    method: 'POST',
    body: { query: graphql },
  });

  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    throw new Error(`Weaviate GraphQL error: ${data.errors.map((e) => e.message).join('; ')}`);
  }

  const rows = data?.data?.Get?.[className] ?? [];
  return rows.map((row) => {
    const distance =
      typeof row?._additional?.distance === 'number' ? row._additional.distance : 1;
    const score = Math.max(0, Math.min(1, 1 - distance));
    return {
      id: row.chunkId || row._additional?.id || '',
      text: row.text ?? '',
      metadata: {
        userId: row.userId ?? '',
        subjectId: row.subjectId ?? '',
        documentId: row.documentId ?? '',
        documentName: row.documentName ?? 'Document',
        page: Math.max(1, Number(row.page) || 1),
        chunkIndex: Math.max(0, Number(row.chunkIndex) || 0),
      },
      distance,
      score,
    };
  });
}

export async function deleteDocumentChunksWeaviate({ userId, documentId }) {
  if (!userId || !documentId) {
    throw Errors.badRequest('Both userId and documentId are required to delete document chunks.');
  }

  const className = await ensureWeaviateCollection();
  const where = {
    operator: 'And',
    operands: [
      { path: ['userId'], operator: 'Equal', valueText: String(userId) },
      { path: ['documentId'], operator: 'Equal', valueText: String(documentId) },
    ],
  };

  await weaviateRequest('/v1/batch/objects', {
    method: 'DELETE',
    body: {
      match: {
        class: className,
        where,
      },
    },
  });
}

export async function pingWeaviate({ timeoutMs = HEALTH_TIMEOUT_MS } = {}) {
  const baseUrl = getWeaviateBaseUrl();
  if (!baseUrl) {
    return false;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(`${baseUrl}/v1/.well-known/ready`, {
      method: 'GET',
      headers: buildWeaviateAuthHeaders(),
      signal: ctrl.signal,
    });
    return resp.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
