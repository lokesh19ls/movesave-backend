import { Router } from 'express';
import { ZodError } from 'zod';
import { requireAuth, type AuthRequest } from '../middleware/auth.middleware';
import {
  moveAiAcceptGoalBodySchema,
  moveAiChatBodySchema,
  moveAiExplainProjectionBodySchema,
  moveAiInsightBodySchema,
  moveAiSummaryBodySchema,
  moveStressChatBodySchema,
  moveStressNarrateBodySchema,
} from '../schemas/moveai.schema';
import * as moveAi from '../services/moveai.service';
import {
  chatMoveStressReview,
  narrateMoveStressReview,
} from '../services/movestress-narration.service';

const router = Router();

function handleError(res: import('express').Response, error: unknown, fallback: string) {
  if (error instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: error.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
    });
    return;
  }
  console.error('[MoveAI]', fallback, error);
  res.status(500).json({ error: fallback });
}

/** POST /moveai/insight — daily insight from client analytics context. */
router.post('/insight', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = moveAiInsightBodySchema.parse(req.body ?? {});
    const result = await moveAi.generateDailyInsight(req.userId!, body);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to generate MoveAI insight');
  }
});

/** POST /moveai/chat — free-form question with analytics context. */
router.post('/chat', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = moveAiChatBodySchema.parse(req.body ?? {});
    const result = await moveAi.answerMoveAiChat(req.userId!, body);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to answer MoveAI chat');
  }
});

/** POST /moveai/explain-projection — narrate deterministic projection ranges. */
router.post('/explain-projection', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = moveAiExplainProjectionBodySchema.parse(req.body ?? {});
    const result = await moveAi.explainProjection(req.userId!, body);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to explain MoveAI projection');
  }
});

/**
 * POST /moveai/movestress/narrate — phrase a finished on-device MoveStress review.
 * Unsafe or empty model text is replaced with localScript.
 */
router.post('/movestress/narrate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = moveStressNarrateBodySchema.parse(req.body ?? {});
    const result = await narrateMoveStressReview(req.userId!, body);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to narrate MoveStress review');
  }
});

/**
 * POST /moveai/movestress/chat — one follow-up about that same review.
 * A non-200 response tells the app to speak its local answer.
 */
router.post('/movestress/chat', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = moveStressChatBodySchema.parse(req.body ?? {});
    const result = await chatMoveStressReview(req.userId!, body);
    if (!result?.text?.trim()) {
      res.status(503).json({ error: 'MoveStress reply unavailable' });
      return;
    }
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to answer MoveStress question');
  }
});

/** POST /moveai/summary — weekly or monthly narrative. */
router.post('/summary', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = moveAiSummaryBodySchema.parse(req.body ?? {});
    const result = await moveAi.generateSummary(req.userId!, body);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to generate MoveAI summary');
  }
});

/**
 * POST /moveai/goals/accept — store accepted weekly AI goal.
 * Does not invent XP; existing mission/workout XP paths remain authoritative.
 */
router.post('/goals/accept', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = moveAiAcceptGoalBodySchema.parse(req.body ?? {});
    const result = await moveAi.acceptMoveAiGoal(req.userId!, body);
    res.status(201).json(result);
  } catch (error) {
    handleError(res, error, 'Failed to accept MoveAI goal');
  }
});

/** GET /moveai/goals — list recently accepted goals. */
router.get('/goals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const limit = Math.min(parseInt(String(req.query.limit ?? '10'), 10) || 10, 50);
    const result = await moveAi.listMoveAiGoals(req.userId!, limit);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to list MoveAI goals');
  }
});

export default router;
