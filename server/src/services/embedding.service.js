import { env } from '../config/env.js';

let extractor = null;
let extractorPromise = null;
let testEmbeddingOverride = null;

function assertStubsAllowed() {
  if (!env.stubsEnabled) {
    throw new Error('Embedding test override is disabled outside test/stub mode.');
  }
}

export function setEmbeddingProviderForTests(fn) {
  assertStubsAllowed();
  if (fn !== null && typeof fn !== 'function') {
    throw new TypeError('Embedding test override must be a function or null.');
  }
  testEmbeddingOverride = fn;
}

export function resetEmbeddingProviderForTests() {
  if (!env.stubsEnabled) return;
  testEmbeddingOverride = null;
}

async function getExtractor() {
  if (extractor) return extractor;
  if (!extractorPromise) {
    extractorPromise = (async () => {
      const { pipeline, env: transformersEnv } = await import('@huggingface/transformers');
      const cacheDir = process.env.TRANSFORMERS_CACHE || process.env.HF_HOME;
      if (cacheDir) {
        transformersEnv.cacheDir = cacheDir;
      }
      const instance = await pipeline('feature-extraction', env.EMBEDDING_MODEL, {
        dtype: 'q8',
      });
      extractor = instance;
      return instance;
    })().catch((err) => {
      extractorPromise = null;
      throw err;
    });
  }
  return extractorPromise;
}

function tensorToVectors(output, expectedCount) {
  if (typeof output?.tolist === 'function') {
    const list = output.tolist();
    if (Array.isArray(list) && list.length > 0 && Array.isArray(list[0])) {
      return list.map((row) => row.map(Number));
    }
    if (Array.isArray(list) && expectedCount === 1) {
      return [list.map(Number)];
    }
  }

  const data = output?.data;
  if (data && output?.dims?.length === 2) {
    const [rows, cols] = output.dims;
    const vectors = [];
    for (let r = 0; r < rows; r += 1) {
      vectors.push(Array.from(data.slice(r * cols, (r + 1) * cols), Number));
    }
    return vectors;
  }

  if (data && expectedCount === 1) {
    return [Array.from(data, Number)];
  }

  throw new Error('Unexpected embedding tensor output shape.');
}

export async function embedTexts(texts = []) {
  if (!Array.isArray(texts)) {
    throw new TypeError('embedTexts expects an array of strings.');
  }
  if (texts.length === 0) {
    return [];
  }

  const cleanTexts = texts.map((t) => String(t ?? '').trim());

  if (env.stubsEnabled && testEmbeddingOverride) {
    return testEmbeddingOverride(cleanTexts);
  }

  const model = await getExtractor();
  const output = await model(cleanTexts, {
    pooling: 'mean',
    normalize: true,
  });

  return tensorToVectors(output, cleanTexts.length);
}

export async function embedQuery(text) {
  const [vector] = await embedTexts([String(text ?? '')]);
  return vector;
}
