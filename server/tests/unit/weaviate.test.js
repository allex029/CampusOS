import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildWeaviateAuthHeaders,
  buildWeaviateWhereFilter,
  getWeaviateBaseUrl,
  normalizeWeaviateClassName,
  resetWeaviateSchemaCache,
  toDeterministicUuid,
} from '../../src/services/weaviate.service.js';
import { getVectorProvider, isWeaviateActive } from '../../src/services/vector.service.js';

describe('Vector DB provider selector', () => {
  it('defaults to chroma when WEAVIATE_URL is empty', () => {
    expect(getVectorProvider({ VECTOR_DB_PROVIDER: undefined, WEAVIATE_URL: '' })).toBe('chroma');
    expect(isWeaviateActive({ VECTOR_DB_PROVIDER: undefined, WEAVIATE_URL: '' })).toBe(false);
  });

  it('auto-selects weaviate when WEAVIATE_URL is set', () => {
    expect(
      getVectorProvider({
        VECTOR_DB_PROVIDER: undefined,
        WEAVIATE_URL: 'https://campusos.weaviate.network',
      }),
    ).toBe('weaviate');
    expect(
      isWeaviateActive({
        VECTOR_DB_PROVIDER: undefined,
        WEAVIATE_URL: 'https://campusos.weaviate.network',
      }),
    ).toBe(true);
  });

  it('respects explicit VECTOR_DB_PROVIDER override', () => {
    expect(
      getVectorProvider({
        VECTOR_DB_PROVIDER: 'chroma',
        WEAVIATE_URL: 'https://campusos.weaviate.network',
      }),
    ).toBe('chroma');
    expect(
      getVectorProvider({
        VECTOR_DB_PROVIDER: 'weaviate',
        WEAVIATE_URL: '',
      }),
    ).toBe('weaviate');
  });
});

describe('Weaviate service helpers', () => {
  beforeEach(() => {
    resetWeaviateSchemaCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes Weaviate URLs and auth headers', () => {
    expect(getWeaviateBaseUrl('')).toBe('');
    expect(getWeaviateBaseUrl('abc.c0.us-east1.gcp.weaviate.cloud/')).toBe(
      'https://abc.c0.us-east1.gcp.weaviate.cloud',
    );
    expect(getWeaviateBaseUrl('http://localhost:8080/')).toBe('http://localhost:8080');

    expect(buildWeaviateAuthHeaders('')).toEqual({ 'Content-Type': 'application/json' });
    expect(buildWeaviateAuthHeaders('  wv-secret-key  ')).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer wv-secret-key',
    });
  });

  it('normalizes class names to valid Weaviate PascalCase identifiers', () => {
    expect(normalizeWeaviateClassName('campusos_chunks')).toBe('Campusos_chunks');
    expect(normalizeWeaviateClassName('CampusOSChunk')).toBe('CampusOSChunk');
    expect(normalizeWeaviateClassName('123bad')).toBe('C_123bad');
  });

  it('generates stable deterministic UUIDv5-shaped identifiers', () => {
    const a = toDeterministicUuid('doc1:chunk:0');
    const b = toDeterministicUuid('doc1:chunk:0');
    const c = toDeterministicUuid('doc1:chunk:1');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('strictly enforces userId isolation in GraphQL where filters', () => {
    expect(() => buildWeaviateWhereFilter({ scope: { type: 'all' } })).toThrow(/userId/i);

    expect(buildWeaviateWhereFilter({ userId: 'u1', scope: { type: 'all' } })).toEqual({
      path: ['userId'],
      operator: 'Equal',
      valueText: 'u1',
    });

    expect(
      buildWeaviateWhereFilter({
        userId: 'u1',
        scope: { type: 'subject', subjectId: 's1' },
      }),
    ).toEqual({
      operator: 'And',
      operands: [
        { path: ['userId'], operator: 'Equal', valueText: 'u1' },
        { path: ['subjectId'], operator: 'Equal', valueText: 's1' },
      ],
    });

    expect(
      buildWeaviateWhereFilter({
        userId: 'u1',
        scope: { type: 'document', documentId: 'd1' },
      }),
    ).toEqual({
      operator: 'And',
      operands: [
        { path: ['userId'], operator: 'Equal', valueText: 'u1' },
        { path: ['documentId'], operator: 'Equal', valueText: 'd1' },
      ],
    });
  });
});
