import { Router } from 'express';
import { ZodError } from 'zod';
import { requireAuth, type AuthRequest } from '../middleware/auth.middleware';
import {
  createEmergencyContactSchema,
  createSafetySessionSchema,
  safetyCheckInSchema,
  sosSchema,
  updateEmergencyContactSchema,
} from '../schemas/safety.schema';
import * as safetyService from '../services/safety.service';

const router = Router();

function handleError(res: import('express').Response, error: unknown, fallback: string) {
  if (error instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: error.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
    });
    return;
  }
  if (error instanceof Error) {
    if (
      error.message === 'Contact not found' ||
      error.message === 'Safety session not found'
    ) {
      res.status(404).json({ error: error.message });
      return;
    }
    if (
      error.message === 'Maximum 5 emergency contacts allowed' ||
      error.message === 'Guardian contact not found' ||
      error.message === 'SOS is not active' ||
      error.message === 'No guardians configured for SOS'
    ) {
      res.status(400).json({ error: error.message });
      return;
    }
    if (error.message === 'SMS dispatch failed' || error.message.startsWith('SMS dispatch failed:')) {
      res.status(503).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: error.message });
    return;
  }
  res.status(500).json({ error: fallback });
}

router.get('/contacts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await safetyService.listEmergencyContacts(req.userId!);
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load emergency contacts');
  }
});

router.post('/contacts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const input = createEmergencyContactSchema.parse(req.body);
    const contact = await safetyService.createEmergencyContact(req.userId!, input);
    res.status(201).json(contact);
  } catch (error) {
    handleError(res, error, 'Failed to create emergency contact');
  }
});

router.put('/contacts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const input = updateEmergencyContactSchema.parse(req.body);
    const contact = await safetyService.updateEmergencyContact(req.userId!, req.params.id, input);
    res.json(contact);
  } catch (error) {
    handleError(res, error, 'Failed to update emergency contact');
  }
});

router.delete('/contacts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    await safetyService.deleteEmergencyContact(req.userId!, req.params.id);
    res.status(204).send();
  } catch (error) {
    handleError(res, error, 'Failed to delete emergency contact');
  }
});

router.post('/sessions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const input = createSafetySessionSchema.parse(req.body);
    const session = await safetyService.createSafetySession(req.userId!, input);
    res.status(201).json(session);
  } catch (error) {
    handleError(res, error, 'Failed to create safety session');
  }
});

router.post('/sessions/:sessionId/check-ins', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { status } = safetyCheckInSchema.parse(req.body);
    await safetyService.recordSafetyCheckIn(req.userId!, req.params.sessionId, status);
    res.status(204).send();
  } catch (error) {
    handleError(res, error, 'Failed to record check-in');
  }
});

router.post('/sessions/:sessionId/sos', requireAuth, async (req: AuthRequest, res) => {
  try {
    const input = sosSchema.parse(req.body);
    const result = await safetyService.triggerSos(req.userId!, req.params.sessionId, input);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to activate SOS');
  }
});

router.post('/sessions/:sessionId/sos/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    await safetyService.cancelSos(req.userId!, req.params.sessionId);
    res.status(204).send();
  } catch (error) {
    handleError(res, error, 'Failed to cancel SOS');
  }
});

router.post('/sessions/:sessionId/complete', requireAuth, async (req: AuthRequest, res) => {
  try {
    await safetyService.completeSafetySession(req.userId!, req.params.sessionId);
    res.status(204).send();
  } catch (error) {
    handleError(res, error, 'Failed to complete safety session');
  }
});

router.get('/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await safetyService.getSafetyHistory(req.userId!);
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load safety history');
  }
});

export default router;
