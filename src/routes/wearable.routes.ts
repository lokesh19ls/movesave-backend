import { Router } from 'express';
import { ZodError } from 'zod';
import { requireAuth, type AuthRequest } from '../middleware/auth.middleware';
import {
  connectWearableSchema,
  getWearableDataQuerySchema,
  syncWearableSchema,
} from '../schemas/wearable.schema';
import {
  connectWearable,
  getWearableConnections,
  getWearableData,
  syncWearableData,
} from '../services/wearable.service';

const router = Router();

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
