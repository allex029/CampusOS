import { env } from '../config/env.js';
import {
  addChunks as addChunksChroma,
  deleteDocumentChunks as deleteDocumentChunksChroma,
  pingChroma,
  queryChunks as queryChunksChroma,
} from './chroma.service.js';
import {
  addChunksWeaviate,
  deleteDocumentChunksWeaviate,
  pingWeaviate,
  queryChunksWeaviate,
} from './weaviate.service.js';

export function getVectorProvider(sourceEnv = env) {
  if (sourceEnv.VECTOR_DB_PROVIDER === 'weaviate' || sourceEnv.VECTOR_DB_PROVIDER === 'chroma') {
    return sourceEnv.VECTOR_DB_PROVIDER;
  }
  return String(sourceEnv.WEAVIATE_URL || '').trim().length > 0 ? 'weaviate' : 'chroma';
}

export function isWeaviateActive(sourceEnv = env) {
  return getVectorProvider(sourceEnv) === 'weaviate';
}

export async function addChunks(params) {
  if (isWeaviateActive()) {
    return addChunksWeaviate(params);
  }
  return addChunksChroma(params);
}

export async function queryChunks(params) {
  if (isWeaviateActive()) {
    return queryChunksWeaviate(params);
  }
  return queryChunksChroma(params);
}

export async function deleteDocumentChunks(params) {
  if (isWeaviateActive()) {
    return deleteDocumentChunksWeaviate(params);
  }
  return deleteDocumentChunksChroma(params);
}

export async function pingVectorStore() {
  if (isWeaviateActive()) {
    return pingWeaviate();
  }
  return pingChroma();
}
