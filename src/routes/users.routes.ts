import { Router } from 'express';
import multer from 'multer';
import { requireAuth, type AuthRequest } from '../middleware/auth.middleware';
import { getApiBaseUrl, buildAvatarUrl, avatarEtag } from '../lib/avatar-url';
import * as avatarService from '../services/avatar.service';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024 },
});

// PUT /users/me/avatar — upload or replace (multipart field: avatar)
router.put('/me/avatar', requireAuth, upload.single('avatar'), async (req: AuthRequest, res) => {
  try {
    if (!req.file?.buffer?.length) {
      res.status(400).json({ message: 'No image provided' });
      return;
    }

    const result = await avatarService.uploadAvatar(
      req.userId!,
      req.file.buffer,
      req.file.mimetype
    );

    const baseUrl = getApiBaseUrl(req);
    res.json({
      avatarUrl: buildAvatarUrl(baseUrl, result.userId, result.avatarUpdatedAt),
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'AVATAR_TOO_LARGE') {
        res.status(413).json({ message: 'Image too large (max 1 MB)' });
        return;
      }
      if (error.message === 'AVATAR_INVALID') {
        res.status(400).json({ message: 'Invalid image file' });
        return;
      }
      if (error.message === 'User not found') {
        res.status(404).json({ message: 'User not found' });
        return;
      }
    }
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ message: 'Image too large (max 1 MB)' });
      return;
    }
    console.error('Avatar upload error:', error);
    res.status(500).json({ message: 'Failed to upload avatar' });
  }
});

// DELETE /users/me/avatar
router.delete('/me/avatar', requireAuth, async (req: AuthRequest, res) => {
  try {
    await avatarService.deleteAvatar(req.userId!);
    res.sendStatus(200);
  } catch (error) {
    if (error instanceof Error && error.message === 'User not found') {
      res.status(404).json({ message: 'User not found' });
      return;
    }
    console.error('Avatar delete error:', error);
    res.status(500).json({ message: 'Failed to remove avatar' });
  }
});

// GET /users/:userId/avatar — public image bytes
router.get('/:userId/avatar', async (req, res) => {
  try {
    const avatar = await avatarService.getAvatarBytes(req.params.userId);
    if (!avatar) {
      res.sendStatus(404);
      return;
    }

    const etag = avatarEtag(avatar.updatedAt);
    res.set('ETag', etag);
    res.set('Cache-Control', 'public, max-age=86400');
    res.set('Content-Type', avatar.mime);

    if (req.get('if-none-match') === etag) {
      res.sendStatus(304);
      return;
    }

    res.send(avatar.data);
  } catch (error) {
    console.error('Avatar serve error:', error);
    res.sendStatus(500);
  }
});

export default router;
