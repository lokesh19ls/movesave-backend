import { Router } from 'express';
import { ZodError } from 'zod';
import { requireAuth, type AuthRequest } from '../middleware/auth.middleware';
import {
  connectWearableSchema,
  getWearableDataQuerySchema,
  realtimeWorkoutMetricSchema,
  startWorkoutSessionSchema,
  syncWearableSchema,
} from '../schemas/wearable.schema';
import {
  connectWearable,
  getWearableConnections,
  getWearableData,
  getLatestWorkoutMetrics,
  getWearableProvidersStatus,
  ingestRealtimeWorkoutMetric,
  startWorkoutSession,
  syncWearableData,
} from '../services/wearable.service';

const router = Router();

// GET /wearables/providers - list supported providers and current user status
router.get('/providers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const providers = await getWearableProvidersStatus(req.userId!);
    res.json(providers);
  } catch (error) {
    console.error('Wearable providers error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /wearables/connections - list connected providers for current user
router.get('/connections', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await getWearableConnections(req.userId!);
    res.json(data);
  } catch (error) {
    console.error('Wearable connections error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /wearables/connect - connect/disconnect provider (Health Connect / HealthKit)
router.post('/connect', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = connectWearableSchema.parse(req.body);
    const result = await connectWearable(req.userId!, parsed);
    res.json(result);
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: error.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
      });
      return;
    }
    console.error('Wearable connect error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /wearables/sync - ingest initial/incremental health samples
router.post('/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = syncWearableSchema.parse(req.body);
    const result = await syncWearableData(req.userId!, parsed);
    res.json(result);
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: error.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
      });
      return;
    }
    console.error('Wearable sync error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /wearables/workout/start - start workout session from watch (e.g. push-ups)
router.post('/workout/start', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = startWorkoutSessionSchema.parse(req.body);
    const result = await startWorkoutSession(req.userId!, parsed);
    res.status(201).json(result);
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: error.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
      });
      return;
    }
    console.error('Workout start error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /wearables/workout/realtime - ingest realtime watch metrics
router.post('/workout/realtime', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = realtimeWorkoutMetricSchema.parse(req.body);
    const result = await ingestRealtimeWorkoutMetric(req.userId!, parsed);
    res.status(201).json(result);
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: error.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
      });
      return;
    }
    if (error instanceof Error && error.message === 'Workout session not found') {
      res.status(404).json({ error: error.message });
      return;
    }
    console.error('Realtime workout metric error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /wearables/workout/:sessionId/latest - fetch latest realtime metrics for a session
router.get('/workout/:sessionId/latest', requireAuth, async (req: AuthRequest, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string, 10) || 30, 200);
    const sessionId = String(req.params.sessionId ?? '').trim();
    if (!sessionId) {
      res.status(400).json({ error: 'sessionId is required' });
      return;
    }
    const result = await getLatestWorkoutMetrics(req.userId!, sessionId, limit);
    res.json(result);
  } catch (error) {
    console.error('Latest workout metric fetch error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /wearables/data - fetch synced samples for charts/insights
router.get('/data', requireAuth, async (req: AuthRequest, res) => {
  try {
    const query = getWearableDataQuerySchema.parse(req.query);
    const data = await getWearableData(req.userId!, query);
    res.json(data);
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: error.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
      });
      return;
    }
    console.error('Wearable data error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
