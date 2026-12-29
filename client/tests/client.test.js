import { describe, it, expect, vi, afterEach } from 'vitest';
import { apiClient, ApiError, setTokenProvider } from '../src/api/client.js';

describe('apiClient baseline', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setTokenProvider(async () => null);
  });

  it('attaches bearer token and query params', async () => {
    setTokenProvider(async () => 'tok-123');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ data: [] }),
    });

    const result = await apiClient.get('/assignments', { params: { page: 2, limit: 10 } });
    expect(result).toEqual({ data: [] });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/assignments?page=2&limit=10',
      expect.objectContaining({
        method: 'GET',
        cache: 'no-store',
        headers: expect.objectContaining({
          Authorization: 'Bearer tok-123',
          'X-CampusOS-Client': '2',
        }),
      }),
    );
  });

  it('throws normalized ApiError on error envelope', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 400,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid field', details: [], requestId: 'r1' },
      }),
    });

    await expect(apiClient.post('/subjects', {})).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid field',
      requestId: 'r1',
    });
    expect(new ApiError(400, 'BAD_REQUEST', 'bad')).toBeInstanceOf(Error);
  });
});
