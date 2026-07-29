import jwt from 'jsonwebtoken';
import { parseDurationSeconds } from './parse-duration';

const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret-change-in-production';

export interface AdminTokenPayload {
  adminId: string;
  email: string;
  role: string;
  type: 'admin';
}

export function signAdminToken(payload: Omit<AdminTokenPayload, 'type'>): string {
  const expiresIn = parseDurationSeconds(process.env.ADMIN_JWT_EXPIRES_IN, 86400);
  return jwt.sign({ ...payload, type: 'admin' as const }, JWT_SECRET, { expiresIn });
}

export function verifyAdminToken(token: string): AdminTokenPayload {
  const payload = jwt.verify(token, JWT_SECRET) as AdminTokenPayload;
  if (payload.type !== 'admin') {
    throw new Error('Not an admin token');
  }
  return payload;
}
