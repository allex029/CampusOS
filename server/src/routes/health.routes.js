import { Router } from 'express';
import { isMongoReady } from '../config/db.js';
import { pingRedis } from '../services/cache.service.js';
import { buildChromaAuthHeaders, getChromaBaseUrl } from '../services/chroma.service.js';
import { getVectorProvider, isWeaviateActive } from '../services/vector.service.js';
import { pingWeaviate } from '../services/weaviate.service.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

router.get('/ready', async (_req, res) => {
  const mongo = isMongoReady();
  const redis = await pingRedis().catch(() => false);
  const vectorProvider = getVectorProvider();

  let vectorUp;
  if (isWeaviateActive()) {
    vectorUp = await pingWeaviate({ timeoutMs: 3000 });
  } else {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    try {
      const baseUrl = getChromaBaseUrl();
      const headers = buildChromaAuthHeaders();
      const resp = await fetch(`${baseUrl}/api/v2/heartbeat`, {
        signal: ctrl.signal,
        ...(Object.keys(headers).length > 0 ? { headers } : {}),
      });
      vectorUp = resp.ok;
    } catch {
      vectorUp = false;
    } finally {
      clearTimeout(timer);
    }
  }

  const allReady = mongo && redis && vectorUp;
  const checks = {
    mongo: mongo ? 'up' : 'down',
    redis: redis ? 'up' : 'down',
    ...(vectorProvider === 'weaviate'
      ? { weaviate: vectorUp ? 'up' : 'down' }
      : { chroma: vectorUp ? 'up' : 'down' }),
  };

  res.status(allReady ? 200 : 503).json({
    status: allReady ? 'ready' : 'degraded',
    checks,
    timestamp: new Date().toISOString(),
  });
});

export default router;
