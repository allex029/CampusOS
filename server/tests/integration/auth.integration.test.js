import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

const cacheMocks = vi.hoisted(() => ({
  invalidateUserCaches: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../src/services/cache.service.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    invalidateUserCaches: cacheMocks.invalidateUserCaches,
  };
});

import { createApp } from '../../src/app.js';
import { User } from '../../src/models/User.js';

function makeStoredUser(overrides = {}) {
  const id = overrides._id || new mongoose.Types.ObjectId();
  const base = {
    _id: id,
    firebaseUid: 'test-uid-1',
    name: 'Alice Smith',
    email: 'alice@example.com',
    course: 'B.Tech CS',
    semester: '5',
    timezone: 'Asia/Kolkata',
    attendanceThreshold: 75,
    ragDocVersion: 1,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    __v: 0,
    ...overrides,
  };
  return {
    ...base,
    toJSON() {
      const { _id, __v, toJSON: _fn, ...rest } = this;
      return { id: String(_id), ...rest };
    },
  };
}

describe('Auth & Core integration', () => {
  const app = createApp();
  let storedUser;

  beforeEach(() => {
    vi.clearAllMocks();
    storedUser = makeStoredUser();
    vi.spyOn(User, 'findOneAndUpdate').mockImplementation(async () => storedUser);
    vi.spyOn(User, 'findById').mockImplementation(async (id) =>
      String(id) === String(storedUser._id) ? storedUser : null,
    );
    vi.spyOn(User, 'findByIdAndUpdate').mockImplementation(async (id, update) => {
      if (String(id) !== String(storedUser._id)) return null;
      storedUser = makeStoredUser({
        ...storedUser,
        ...(update.$set || {}),
        updatedAt: new Date('2026-01-03T00:00:00.000Z'),
      });
      return storedUser;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sets strict Helmet security headers on responses and hides x-powered-by', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  });

  it('allows configured CORS origin with credentials and blocks unauthorized origins with 403', async () => {
    const allowedRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowedRes.headers['access-control-allow-credentials']).toBe('true');

    const deniedRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://attacker.example.com');
    expect(deniedRes.status).toBe(403);
    expect(deniedRes.body.error.code).toBe('FORBIDDEN');
    expect(deniedRes.body.error.requestId).toBeTruthy();
  });

  it('rejects unauthenticated and malformed Bearer requests to GET /api/v1/me', async () => {
    const noHeader = await request(app).get('/api/v1/me');
    expect(noHeader.status).toBe(401);
    expect(noHeader.body.error.code).toBe('UNAUTHORIZED');
    expect(noHeader.body.error.requestId).toBeTruthy();

    const malformed = await request(app)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer test:missing-email');
    expect(malformed.status).toBe(401);
    expect(malformed.body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns normalized user profile on GET /api/v1/me with valid test stub token', async () => {
    const res = await request(app)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer test:test-uid-1:alice@example.com:Alice Smith');

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      id: String(storedUser._id),
      firebaseUid: 'test-uid-1',
      name: 'Alice Smith',
      email: 'alice@example.com',
      course: 'B.Tech CS',
      semester: '5',
      timezone: 'Asia/Kolkata',
      attendanceThreshold: 75,
      ragDocVersion: 1,
    });
    expect(res.body.data._id).toBeUndefined();
    expect(res.body.data.__v).toBeUndefined();
  });

  it('updates profile fields via PATCH /api/v1/me without invalidating cache when threshold and timezone are unchanged', async () => {
    const res = await request(app)
      .patch('/api/v1/me')
      .set('Authorization', 'Bearer test:test-uid-1:alice@example.com:Alice Smith')
      .send({ name: 'Alice Updated', course: 'M.Tech AI', semester: '2' });

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Alice Updated');
    expect(res.body.data.course).toBe('M.Tech AI');
    expect(res.body.data.semester).toBe('2');
    expect(res.body.data.timezone).toBe('Asia/Kolkata');
    expect(cacheMocks.invalidateUserCaches).not.toHaveBeenCalled();
  });

  it('invalidates dashboard cache when timezone changes', async () => {
    const res = await request(app)
      .patch('/api/v1/me')
      .set('Authorization', 'Bearer test:test-uid-1:alice@example.com:Alice Smith')
      .send({ timezone: 'UTC' });

    expect(res.status).toBe(200);
    expect(res.body.data.timezone).toBe('UTC');
    expect(cacheMocks.invalidateUserCaches).toHaveBeenCalledTimes(1);
    expect(cacheMocks.invalidateUserCaches).toHaveBeenCalledWith(String(storedUser._id), [
      'dashboard',
    ]);
  });

  it('invalidates attendance and dashboard caches when attendanceThreshold changes', async () => {
    const res = await request(app)
      .patch('/api/v1/me')
      .set('Authorization', 'Bearer test:test-uid-1:alice@example.com:Alice Smith')
      .send({ attendanceThreshold: 80 });

    expect(res.status).toBe(200);
    expect(res.body.data.attendanceThreshold).toBe(80);
    expect(cacheMocks.invalidateUserCaches).toHaveBeenCalledTimes(1);
    expect(cacheMocks.invalidateUserCaches).toHaveBeenCalledWith(String(storedUser._id), [
      'attendance',
      'dashboard',
    ]);
  });

  it('does not invalidate caches when attendanceThreshold is unchanged', async () => {
    const res = await request(app)
      .patch('/api/v1/me')
      .set('Authorization', 'Bearer test:test-uid-1:alice@example.com:Alice Smith')
      .send({ attendanceThreshold: 75 });

    expect(res.status).toBe(200);
    expect(res.body.data.attendanceThreshold).toBe(75);
    expect(cacheMocks.invalidateUserCaches).not.toHaveBeenCalled();
  });

  it('rejects invalid timezone, out-of-range threshold, and mass-assignment fields', async () => {
    const badTz = await request(app)
      .patch('/api/v1/me')
      .set('Authorization', 'Bearer test:test-uid-1:alice@example.com:Alice Smith')
      .send({ timezone: 'Not/A_Zone' });
    expect(badTz.status).toBe(400);
    expect(badTz.body.error.code).toBe('VALIDATION_ERROR');

    const badThreshold = await request(app)
      .patch('/api/v1/me')
      .set('Authorization', 'Bearer test:test-uid-1:alice@example.com:Alice Smith')
      .send({ attendanceThreshold: 150 });
    expect(badThreshold.status).toBe(400);
    expect(badThreshold.body.error.code).toBe('VALIDATION_ERROR');

    const massAssign = await request(app)
      .patch('/api/v1/me')
      .set('Authorization', 'Bearer test:test-uid-1:alice@example.com:Alice Smith')
      .send({ ragDocVersion: 999 });
    expect(massAssign.status).toBe(400);
    expect(massAssign.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 BAD_REQUEST on malformed JSON payload', async () => {
    const res = await request(app)
      .patch('/api/v1/me')
      .set('Authorization', 'Bearer test:test-uid-1:alice@example.com:Alice Smith')
      .set('Content-Type', 'application/json')
      .send('{ "name": ');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
    expect(res.body.error.requestId).toBeTruthy();
  });

  it('disables ETag/caching on /api/v1/me and triggers Clear-Site-Data for stale clients', async () => {
    const stale = await request(app)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer test:test-uid-1:alice@example.com:Alice Smith');

    expect(stale.status).toBe(200);
    expect(stale.headers['cache-control']).toBe('private, no-store');
    expect(stale.headers.pragma).toBe('no-cache');
    expect(stale.headers.etag).toBeUndefined();
    expect(stale.headers['clear-site-data']).toBe('"cache"');

    const fresh = await request(app)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer test:test-uid-1:alice@example.com:Alice Smith')
      .set('X-CampusOS-Client', '2');

    expect(fresh.status).toBe(200);
    expect(fresh.headers['cache-control']).toBe('private, no-store');
    expect(fresh.headers.etag).toBeUndefined();
    expect(fresh.headers['clear-site-data']).toBeUndefined();
  });
});
