import jwt from 'jsonwebtoken';
import { parseDurationSeconds } from './parse-duration';

const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret-change-in-production';

export interface TokenPayload {
  userId: string;
  email: string;
}

export function signToken(payload: TokenPayload): string {
  const expiresIn = parseDurationSeconds(process.env.JWT_EXPIRES_IN, 604800);
  return jwt.sign(payload, JWT_SECRET, { expiresIn });
}

export function verifyToken(token: string): TokenPayload {
  return jwt.verify(token, JWT_SECRET) as TokenPayload;
}
