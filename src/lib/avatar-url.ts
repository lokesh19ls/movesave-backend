import type { Request } from 'express';

/** Public base URL for absolute avatar links (set on EB/Render behind proxy). */
export function getApiBaseUrl(req: Request): string {
  const configured = process.env.API_PUBLIC_URL?.replace(/\/$/, '');
  if (configured) return configured;
  const proto = (req.get('x-forwarded-proto') ?? req.protocol).split(',')[0].trim();
  const host = (req.get('x-forwarded-host') ?? req.get('host') ?? 'localhost').split(',')[0].trim();
  return `${proto}://${host}`;
}

export function buildAvatarUrl(
  baseUrl: string,
  userHandle: string,
  avatarUpdatedAt: Date | null | undefined
): string | null {
  if (!avatarUpdatedAt) return null;
  const v = avatarUpdatedAt.getTime();
  return `${baseUrl.replace(/\/$/, '')}/users/${encodeURIComponent(userHandle)}/avatar?v=${v}`;
}

export function avatarEtag(updatedAt: Date): string {
  return `W/"avatar-${updatedAt.getTime()}"`;
}
