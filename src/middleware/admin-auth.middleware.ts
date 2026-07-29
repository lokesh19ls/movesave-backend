import { Request, Response, NextFunction } from 'express';
import { verifyAdminToken } from '../lib/admin-jwt';

export interface AdminAuthRequest extends Request {
  adminId?: string;
  adminRole?: string;
}

export function requireAdminAuth(req: AdminAuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ message: 'Missing or invalid Authorization header' });
    return;
  }
  const token = authHeader.slice(7);
  try {
    const payload = verifyAdminToken(token);
    req.adminId = payload.adminId;
    req.adminRole = payload.role;
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired token' });
  }
}
