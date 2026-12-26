import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';
import { buildPaginationMeta, parsePagination } from '../../src/utils/pagination.js';

describe('Phase 0 foundation', () => {
  it('GET /api/v1/health returns ok', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.uptime).toBe('number');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('rejects unknown route with standard error shape', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(res.body.error.requestId).toBeTruthy();
  });

  it('forbids ALLOW_TEST_STUBS in production', () => {
    expect(() =>
      loadEnv({ NODE_ENV: 'production', ALLOW_TEST_STUBS: 'true' }),
    ).toThrow(/ALLOW_TEST_STUBS/);
  });

  it('computes pagination bounds and metadata safely', () => {
    const parsed = parsePagination({ page: '0', limit: '999', sortOrder: 'asc' });
    expect(parsed.page).toBe(1);
    expect(parsed.limit).toBe(100);
    expect(parsed.sortOrder).toBe(1);

    const meta = buildPaginationMeta(2, 10, 25);
    expect(meta).toEqual({
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
      hasNext: true,
      hasPrev: true,
    });
  });
});
