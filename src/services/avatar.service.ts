import { prisma } from '../lib/prisma';
import { buildAvatarUrl } from '../lib/avatar-url';

const MAX_AVATAR_BYTES = 1024 * 1024; // 1 MB

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function isLikelyImage(buffer: Buffer): boolean {
  if (buffer.length < 4) return false;
  // JPEG
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return true;
  // PNG
  if (buffer[0] === 0x89 && buffer[1] === 0x50) return true;
  // WebP
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return true;
  }
  return false;
}

async function resolveInternalUserId(userIdOrHandle: string): Promise<string | null> {
  const user = await prisma.user.findFirst({
    where: { OR: [{ id: userIdOrHandle }, { userId: userIdOrHandle }] },
    select: { id: true },
  });
  return user?.id ?? null;
}

export type AvatarUserFields = {
  userId: string;
  avatarUpdatedAt: Date | null;
};

export function avatarUrlForUser(
  baseUrl: string,
  user: AvatarUserFields
): string | null {
  return buildAvatarUrl(baseUrl, user.userId, user.avatarUpdatedAt);
}

export async function uploadAvatar(
  userIdOrHandle: string,
  buffer: Buffer,
  mimeType: string
): Promise<{ userId: string; avatarUpdatedAt: Date }> {
  if (buffer.length > MAX_AVATAR_BYTES) {
    throw new Error('AVATAR_TOO_LARGE');
  }
  if (!isLikelyImage(buffer)) {
    throw new Error('AVATAR_INVALID');
  }

  const mime = ALLOWED_MIMES.has(mimeType) ? mimeType : 'image/jpeg';
  const internalId = await resolveInternalUserId(userIdOrHandle);
  if (!internalId) throw new Error('User not found');

  const now = new Date();
  const updated = await prisma.user.update({
    where: { id: internalId },
    data: {
      avatarData: buffer,
      avatarMime: mime,
      avatarUpdatedAt: now,
    },
    select: { userId: true, avatarUpdatedAt: true },
  });

  return {
    userId: updated.userId,
    avatarUpdatedAt: updated.avatarUpdatedAt!,
  };
}

export async function deleteAvatar(userIdOrHandle: string): Promise<void> {
  const internalId = await resolveInternalUserId(userIdOrHandle);
  if (!internalId) throw new Error('User not found');

  const now = new Date();
  await prisma.user.update({
    where: { id: internalId },
    data: {
      avatarData: null,
      avatarMime: null,
      avatarUpdatedAt: now,
    },
  });
}

export async function getAvatarBytes(userIdOrHandle: string) {
  const user = await prisma.user.findFirst({
    where: { OR: [{ id: userIdOrHandle }, { userId: userIdOrHandle }] },
    select: {
      avatarData: true,
      avatarMime: true,
      avatarUpdatedAt: true,
    },
  });

  if (!user?.avatarData || !user.avatarUpdatedAt) return null;

  return {
    data: Buffer.from(user.avatarData),
    mime: user.avatarMime ?? 'image/jpeg',
    updatedAt: user.avatarUpdatedAt,
  };
}

export async function getUserAvatarFields(userIdOrHandle: string) {
  return prisma.user.findFirst({
    where: { OR: [{ id: userIdOrHandle }, { userId: userIdOrHandle }] },
    select: { userId: true, avatarUpdatedAt: true },
  });
}
