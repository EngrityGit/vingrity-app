import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { db } from '../db/index';
import { getSecret } from '../lib/secret';

export type Role = 'admin' | 'supervisor' | 'technician' | 'viewer';

export interface AuthUser { id: string; email: string; name: string; role: Role; }
export interface AuthRequest extends Request { user?: AuthUser; }

export function generateToken(user: AuthUser): string {
  return jwt.sign({ id: user.id }, getSecret(), { expiresIn: '12h' });
}

function readToken(req: Request): string | null {
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7) : null;
}

/** The account must be approved and active on every request, so deactivating someone takes effect immediately. */
async function loadUser(id: string): Promise<AuthUser | null> {
  const u = await db.get<any>("SELECT id, email, name, role, is_active, status FROM users WHERE id = ?", [id]);
  if (!u || !u.is_active || u.status !== 'approved') return null;
  return { id: u.id, email: u.email, name: u.name, role: u.role };
}

export async function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  const token = readToken(req);
  if (!token) return res.status(401).json({ error: 'Please sign in to continue' });
  let decoded: { id: string };
  try { decoded = jwt.verify(token, getSecret()) as { id: string }; }
  catch { return res.status(401).json({ error: 'Your session has expired. Please sign in again.' }); }
  const user = await loadUser(decoded.id);
  if (!user) return res.status(401).json({ error: 'Your account is not active' });
  req.user = user;
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Please sign in to continue' });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'You do not have permission to do that' });
    next();
  };
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  const token = readToken(req);
  if (token) {
    try { req.user = (await loadUser((jwt.verify(token, getSecret()) as { id: string }).id)) || undefined; } catch { /* anonymous */ }
  }
  next();
}

export const isManager = (u?: AuthUser) => !!u && (u.role === 'admin' || u.role === 'supervisor');

/** Admins/supervisors see every job; technicians only jobs assigned to them or created by them. */
export async function canAccessJob(user: AuthUser, jobId: string): Promise<boolean> {
  if (isManager(user)) return true;
  if (user.role === 'viewer') return true; // read-only role; report visibility is limited separately
  const row = await db.get(
    'SELECT 1 FROM jobs j LEFT JOIN job_assignments a ON a.job_id = j.id AND a.user_id = ? WHERE j.id = ? AND (a.id IS NOT NULL OR j.created_by = ?)',
    [user.id, jobId, user.id]);
  return !!row;
}
