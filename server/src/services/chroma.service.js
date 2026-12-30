import { ChromaClient } from 'chromadb';
import { env } from '../config/env.js';
import { Errors } from '../utils/AppError.js';

const ADD_BATCH_SIZE = 100;

let clientInstance = null;
let collectionInstance = null;
let testCollectionOverride = null;

function assertStubsAllowed() {
  if (!env.stubsEnabled) {
    throw new Error('Chroma test override is disabled outside test/stub mode.');
  }
}

export function setChromaCollectionForTests(collection) {
  assertStubsAllowed();
  testCollectionOverride = collection;
}

export function resetChromaCollectionForTests() {
  if (!env.stubsEnabled) return;
  testCollectionOverride = null;
}

const DEFAULT_LOCAL_CHROMA_URL = 'http://localhost:8000';
const DEFAULT_CLOUD_CHROMA_URL = 'https://api.trychroma.com';

export function buildChromaAuthHeaders(apiKey = env.CHROMA_API_KEY) {
  const token = String(apiKey || '').trim();
  return token ? { 'x-chroma-token': token } : {};
}

export function getChromaBaseUrl(
  chromaUrl = env.CHROMA_URL,
  apiKey = env.CHROMA_API_KEY,
) {
  const normalizedUrl = String(chromaUrl || '').trim().replace(/\/+$/, '');
  const hasApiKey = String(apiKey || '').trim().length > 0;
  if (hasApiKey && (!normalizedUrl || normalizedUrl === DEFAULT_LOCAL_CHROMA_URL)) {
    return DEFAULT_CLOUD_CHROMA_URL;
  }
  return normalizedUrl || DEFAULT_LOCAL_CHROMA_URL;
}

export function parseChromaUrl(
  chromaUrl = env.CHROMA_URL,
  {
    apiKey = env.CHROMA_API_KEY,
    tenant = env.CHROMA_TENANT,
    database = env.CHROMA_DATABASE,
  } = {},
) {
  const resolvedUrl = getChromaBaseUrl(chromaUrl, apiKey);
  const url = new URL(resolvedUrl);
  const ssl = url.protocol === 'https:';
  const port = url.port ? Number(url.port) : ssl ? 443 : 80;
  const headers = buildChromaAuthHeaders(apiKey);
  return {
    host: url.hostname,
    port,
    ssl,
    tenant,
    database,
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
  };
}

export function getChromaClient() {
  if (!clientInstance) {
    clientInstance = new ChromaClient(parseChromaUrl(env.CHROMA_URL));
  }
  return clientInstance;
}

export async function getCollection() {
  if (env.stubsEnabled && testCollectionOverride) {
    return testCollectionOverride;
  }
  if (!collectionInstance) {
    const client = getChromaClient();
    collectionInstance = await client.getOrCreateCollection({
      name: env.CHROMA_COLLECTION,
      metadata: { 'hnsw:space': 'cosine' },
      embeddingFunction: null,
    });
  }
  return collectionInstance;
}

export function buildWhereFilter({ userId, scope }) {
  if (!userId) {
    throw Errors.badRequest('userId is required for vector search isolation.');
  }
  const userClause = { userId: String(userId) };

  if (scope?.type === 'subject' && scope.subjectId) {
    return {
      $and: [userClause, { subjectId: String(scope.subjectId) }],
    };
  }
  if (scope?.type === 'document' && scope.documentId) {
    return {
      $and: [userClause, { documentId: String(scope.documentId) }],
    };
  }
  return userClause;
}

export async function addChunks({ chunks, embeddings }) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return 0;
  }
  if (!Array.isArray(embeddings) || embeddings.length !== chunks.length) {
    throw new Error('Chunks and embeddings length mismatch.');
  }

  const collection = await getCollection();

  for (let i = 0; i < chunks.length; i += ADD_BATCH_SIZE) {
    const batchChunks = chunks.slice(i, i + ADD_BATCH_SIZE);
    const batchEmbeddings = embeddings.slice(i, i + ADD_BATCH_SIZE);
    await collection.add({
      ids: batchChunks.map((c) => c.id),
      embeddings: batchEmbeddings,
      documents: batchChunks.map((c) => c.text),
      metadatas: batchChunks.map((c) => c.metadata),
    });
  }

  return chunks.length;
}

export async function queryChunks({ userId, scope, queryEmbedding, topK = env.RAG_TOP_K }) {
  const collection = await getCollection();
  const where = buildWhereFilter({ userId, scope });

  const result = await collection.query({
    queryEmbeddings: [queryEmbedding],
    nResults: topK,
    where,
    include: ['documents', 'metadatas', 'distances'],
  });

  const ids = result?.ids?.[0] ?? [];
  const documents = result?.documents?.[0] ?? [];
  const metadatas = result?.metadatas?.[0] ?? [];
  const distances = result?.distances?.[0] ?? [];

  return ids.map((id, idx) => {
    const distance = typeof distances[idx] === 'number' ? distances[idx] : 1;
    const score = Math.max(0, Math.min(1, 1 - distance));
    return {
      id,
      text: documents[idx] ?? '',
      metadata: metadatas[idx] ?? {},
      distance,
      score,
    };
  });
}

export async function deleteDocumentChunks({ userId, documentId }) {
  if (!userId || !documentId) {
    throw Errors.badRequest('Both userId and documentId are required to delete document chunks.');
  }

  const collection = await getCollection();
  await collection.delete({
    where: {
      $and: [{ userId: String(userId) }, { documentId: String(documentId) }],
    },
  });
}

export async function pingChroma() {
  if (env.stubsEnabled && testCollectionOverride) {
    return true;
  }
  try {
    const client = getChromaClient();
    await client.heartbeat();
    return true;
  } catch {
    return false;
  }
}
