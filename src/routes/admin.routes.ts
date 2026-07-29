import { Router } from 'express';
import { ZodError } from 'zod';
import { requireAdminAuth, type AdminAuthRequest } from '../middleware/admin-auth.middleware';
import { getApiBaseUrl } from '../lib/avatar-url';
import {
  adminActivityListQuerySchema,
  adminChangePasswordSchema,
  adminFeedbackListQuerySchema,
  adminFeedbackPatchSchema,
  adminLoginSchema,
  adminNotificationSchema,
  adminUserListQuerySchema,
  adminUserStatusSchema,
  adminUserVerifySchema,
} from '../schemas/admin.schema';
import * as adminAuth from '../services/admin-auth.service';
import * as adminService from '../services/admin.service';

const router = Router();

function handleError(res: import('express').Response, error: unknown, fallback: string) {
  if (error instanceof ZodError) {
    res.status(400).json({
      message: 'Validation failed',
      details: error.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
    });
    return;
  }
  if (error instanceof Error) {
    if (error.message === 'Invalid email or password' || error.message === 'Current password is incorrect') {
      res.status(401).json({ message: error.message });
      return;
    }
    if (error.message === 'User not found' || error.message.includes('Record to update not found')) {
      res.status(404).json({ message: 'Not found' });
      return;
    }
    res.status(500).json({ message: error.message });
    return;
  }
  res.status(500).json({ message: fallback });
}

// --- Auth (public) ---
router.post('/auth/login', async (req, res) => {
  try {
    const parsed = adminLoginSchema.parse(req.body);
    const result = await adminAuth.adminLogin(parsed);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Login failed');
  }
});

router.get('/auth/profile', requireAdminAuth, async (req: AdminAuthRequest, res) => {
  try {
    const profile = await adminAuth.getAdminProfile(req.adminId!);
    res.json({ user: profile });
  } catch (error) {
    handleError(res, error, 'Failed to load profile');
  }
});

router.post('/auth/change-password', requireAdminAuth, async (req: AdminAuthRequest, res) => {
  try {
    const parsed = adminChangePasswordSchema.parse(req.body);
    await adminAuth.changeAdminPassword(req.adminId!, parsed);
    res.json({ message: 'Password changed' });
  } catch (error) {
    handleError(res, error, 'Failed to change password');
  }
});

// --- Protected routes ---
router.use(requireAdminAuth);

router.get('/dashboard', async (req, res) => {
  try {
    const data = await adminService.getAdminDashboard(getApiBaseUrl(req));
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load dashboard');
  }
});

router.get('/users', async (req, res) => {
  try {
    const query = adminUserListQuerySchema.parse(req.query);
    const result = await adminService.listAdminUsers(query, getApiBaseUrl(req));
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to list users');
  }
});

router.get('/users/:id', async (req, res) => {
  try {
    const data = await adminService.getAdminUserDetail(req.params.id, getApiBaseUrl(req));
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load user');
  }
});

router.get('/users/:id/activities', async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const result = await adminService.listUserActivities(
      req.params.id,
      page,
      limit,
      getApiBaseUrl(req)
    );
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to list user activities');
  }
});

router.patch('/users/:id/status', async (req, res) => {
  try {
    const parsed = adminUserStatusSchema.parse(req.body);
    const user = await adminService.updateUserStatus(req.params.id, parsed);
    res.json({ user });
  } catch (error) {
    handleError(res, error, 'Failed to update user status');
  }
});

router.post('/users/:id/reset-password', async (req, res) => {
  try {
    const result = await adminService.resetUserPassword(req.params.id);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to reset password');
  }
});

router.patch('/users/:id/verify', async (req, res) => {
  try {
    const parsed = adminUserVerifySchema.parse(req.body);
    const user = await adminService.verifyUser(req.params.id, parsed.isVerified);
    res.json({ user });
  } catch (error) {
    handleError(res, error, 'Failed to verify user');
  }
});

router.get('/activities', async (req, res) => {
  try {
    const query = adminActivityListQuerySchema.parse(req.query);
    const result = await adminService.listAdminActivities(query, getApiBaseUrl(req));
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to list activities');
  }
});

router.get('/analytics', async (_req, res) => {
  try {
    const data = await adminService.getAdminAnalytics();
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load analytics');
  }
});

router.get('/challenges', async (_req, res) => {
  try {
    const data = await adminService.getAdminChallenges();
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load challenges');
  }
});

router.get('/leaderboard', async (req, res) => {
  try {
    const data = await adminService.getAdminLeaderboard(getApiBaseUrl(req));
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load leaderboard');
  }
});

router.get('/feedback', async (req, res) => {
  try {
    const query = adminFeedbackListQuerySchema.parse(req.query);
    const result = await adminService.listFeedback(query.page, query.limit, getApiBaseUrl(req));
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to list feedback');
  }
});

router.patch('/feedback/:id', async (req, res) => {
  try {
    const parsed = adminFeedbackPatchSchema.parse(req.body);
    const feedback = await adminService.updateFeedback(req.params.id, parsed.isResolved);
    res.json({ feedback });
  } catch (error) {
    handleError(res, error, 'Failed to update feedback');
  }
});

router.delete('/feedback/:id', async (req, res) => {
  try {
    await adminService.deleteFeedback(req.params.id);
    res.status(200).json({ message: 'Deleted' });
  } catch (error) {
    handleError(res, error, 'Failed to delete feedback');
  }
});

router.post('/notifications', async (req, res) => {
  try {
    const parsed = adminNotificationSchema.parse(req.body);
    const result = await adminService.sendAdminNotification(parsed);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to send notification');
  }
});

router.get('/admins', async (_req, res) => {
  try {
    const admins = await adminAuth.listAdmins();
    res.json({ admins });
  } catch (error) {
    handleError(res, error, 'Failed to list admins');
  }
});

router.get('/system-info', async (_req, res) => {
  res.json(adminService.getSystemInfo());
});

export default router;
