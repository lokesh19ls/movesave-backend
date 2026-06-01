import { Router } from 'express';
import { ZodError } from 'zod';
import { requireAuth, type AuthRequest } from '../middleware/auth.middleware';
import {
  aiRefreshSchema,
  chatSuggestionsQuerySchema,
  createChatSessionSchema,
  sendChatMessageSchema,
} from '../schemas/ai.schema';
import {
  CoachRefreshCooldownError,
  getCoachDashboard,
  refreshCoachDashboard,
} from '../services/ai-coaching.service';
import * as aiChat from '../services/ai-chat.service';
import { normalizePersonalityId } from '../services/ai-context-engine.service';

const router = Router();

// GET /ai/coach/dashboard — Flutter CoachDashboard contract
router.get('/coach/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dashboard = await getCoachDashboard(req.userId!);
    if (!dashboard) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json(dashboard);
  } catch (error) {
    console.error('AI coach dashboard error:', error);
    res.status(500).json({ error: 'Failed to load AI coach dashboard' });
  }
});

// POST /ai/coach/refresh — regenerate; 429 on ~5min cooldown unless force:true
router.post('/coach/refresh', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { force } = aiRefreshSchema.parse(req.body ?? {});
    const dashboard = await refreshCoachDashboard(req.userId!, force ?? false);
    res.json(dashboard);
  } catch (error) {
    if (error instanceof CoachRefreshCooldownError) {
      res.status(429).json({
        message: error.message,
        retryAfterMs: error.retryAfterMs,
      });
      return;
    }
    if (error instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: error.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
      });
      return;
    }
    console.error('AI coach refresh error:', error);
    res.status(500).json({ error: 'Failed to refresh AI coach insights' });
  }
});

// GET /ai/chat/suggestions
router.get('/chat/suggestions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { personality } = chatSuggestionsQuerySchema.parse(req.query);
    const data = await aiChat.getChatSuggestions(
      req.userId!,
      normalizePersonalityId(personality)
    );
    res.json(data);
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({ error: 'Invalid query' });
      return;
    }
    res.status(500).json({ error: 'Failed to load suggestions' });
  }
});

// POST /ai/chat/sessions
router.post('/chat/sessions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = createChatSessionSchema.parse(req.body ?? {});
    const created = await aiChat.createChatSession(req.userId!, body);
    res.status(201).json(created);
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: error.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
      });
      return;
    }
    if (error instanceof Error && error.message === 'Invalid personality') {
      res.status(400).json({ error: error.message });
      return;
    }
    console.error('Create chat session error:', error);
    res.status(500).json({ error: 'Failed to create chat session' });
  }
});

// GET /ai/chat/sessions
router.get('/chat/sessions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 50);
    const sessions = await aiChat.listChatSessions(req.userId!, limit);
    res.json({ sessions });
  } catch (error) {
    res.status(500).json({ error: 'Failed to list chat sessions' });
  }
});

// GET /ai/chat/sessions/:sessionId/messages
router.get('/chat/sessions/:sessionId/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await aiChat.getSessionMessages(req.userId!, req.params.sessionId);
    if (!data) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load messages' });
  }
});

// DELETE /ai/chat/sessions/:sessionId
router.delete('/chat/sessions/:sessionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ok = await aiChat.deleteChatSession(req.userId!, req.params.sessionId);
    if (!ok) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete session' });
  }
});

function sseErrorMessage(code: string): string {
  if (code === 'unsafe_message' || code === 'unsafe_content') {
    return aiChat.UNSAFE_RESPONSE_REPLACEMENT;
  }
  if (code === 'Session not found') return 'Chat session not found';
  if (code === 'User not found') return 'User not found';
  return code;
}

// POST /ai/chat/sessions/:sessionId/messages
router.post('/chat/sessions/:sessionId/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { message, stream } = sendChatMessageSchema.parse(req.body ?? {});

    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      for await (const event of aiChat.streamChatMessage(
        req.userId!,
        req.params.sessionId,
        message
      )) {
        if (event.type === 'chunk') {
          res.write(`event: chunk\ndata: ${JSON.stringify({ text: event.text })}\n\n`);
        } else if (event.type === 'done') {
          res.write(`event: done\ndata: ${JSON.stringify(event.result)}\n\n`);
        } else if (event.type === 'error') {
          const status =
            event.error === 'unsafe_message' || event.error === 'unsafe_content' ? 400 : 500;
          res.write(
            `event: error\ndata: ${JSON.stringify({
              message: sseErrorMessage(event.error),
              status,
            })}\n\n`
          );
        }
      }
      res.end();
      return;
    }

    const result = await aiChat.sendChatMessage(req.userId!, req.params.sessionId, message);
    res.json(result);
  } catch (error) {
    if (error instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: error.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
      });
      return;
    }
    if (error instanceof Error) {
      if (error.message === 'unsafe_message' || error.message === 'unsafe_content') {
        res.status(400).json({
          message: aiChat.UNSAFE_RESPONSE_REPLACEMENT,
        });
        return;
      }
      if (error.message === 'Session not found') {
        res.status(404).json({ error: error.message });
        return;
      }
    }
    console.error('Chat message error:', error);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

export default router;
