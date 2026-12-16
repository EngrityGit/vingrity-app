import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index';
import { authenticate, requireRole, AuthRequest, isManager } from '../middleware/auth';
import { passwordProblem } from './auth';
import { newToken, sha256 } from '../lib/secret';
import { sendMail, APP_URL } from '../lib/mailer';
import { notify, audit } from '../lib/notify';

export const usersRouter = Router();
usersRouter.use(authenticate);

const ROLES = ['admin', 'supervisor', 'technician', 'viewer'];
const COLS = 'id, email, name, role, requested_role, cert_level, cert_number, phone, employment_type, company_name, status, is_active, last_login_at, created_at';

/** Lightweight list for pickers (assign a technician, choose an owner). */
usersRouter.get('/directory', requireRole('admin', 'supervisor'), async (_req, res: Response) => {
  res.json(await db.all(`SELECT id, name, role, cert_level, employment_type, company_name FROM users WHERE is_active = TRUE AND status = 'approved' ORDER BY name`));
});

usersRouter.get('/', requireRole('admin', 'supervisor'), async (_req, res: Response) => {
  res.json(await db.all(`SELECT ${COLS},
      (SELECT COUNT(*) FROM job_assignments a JOIN jobs j ON j.id = a.job_id WHERE a.user_id = users.id AND j.status = 'active') AS active_jobs,
      (SELECT COUNT(*) FROM credentials c WHERE c.user_id = users.id AND c.expires_on IS NOT NULL AND c.expires_on < CURRENT_DATE + 30) AS credentials_attention
    FROM users ORDER BY (status = 'pending') DESC, name`));
});

usersRouter.get('/:id', async (req: AuthRequest, res: Response) => {
  if (req.params.id !== req.user!.id && !isManager(req.user)) return res.status(403).json({ error: 'You do not have permission to do that' });
  const user = await db.get(`SELECT ${COLS} FROM users WHERE id = ?`, [req.params.id]);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json(user);
});

usersRouter.post('/', requireRole('admin'), async (req: AuthRequest, res: Response) => {
  const { email, password, name, role, certLevel, certNumber, phone, employmentType } = req.body || {};
  if (!email || !password || !name || !role) return res.status(400).json({ error: 'Name, email, password and role are required' });
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role' });
  const pwErr = passwordProblem(password);
  if (pwErr) return res.status(400).json({ error: pwErr });
  if (await db.get('SELECT 1 FROM users WHERE lower(email) = ?', [String(email).toLowerCase()])) return res.status(409).json({ error: 'Email already registered' });
  const id = uuidv4();
  await db.run(`INSERT INTO users (id, email, password_hash, name, role, requested_role, status, cert_level, cert_number, phone, employment_type, must_change_password)
    VALUES (?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?, ?, TRUE)`, [id, String(email).toLowerCase(), await bcrypt.hash(password, 12), name, role, role, certLevel || null, certNumber || null, phone || null, employmentType || 'employee']);
  await audit(req.user!.id, 'user_create', 'user', id, { role }, req.ip);
  res.status(201).json(await db.get(`SELECT ${COLS} FROM users WHERE id = ?`, [id]));
});

/** Change role, details, or deactivate / reactivate (isActive). */
usersRouter.put('/:id', requireRole('admin'), async (req: AuthRequest, res: Response) => {
  const { name, role, certLevel, certNumber, phone, isActive, employmentType, companyName } = req.body || {};
  const target = await db.get<any>('SELECT id FROM users WHERE id = ?', [req.params.id]);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role' });
  if (req.params.id === req.user!.id && (role !== 'admin' || isActive === false)) return res.status(400).json({ error: 'You cannot remove your own admin access' });
  await db.run(`UPDATE users SET name = ?, role = ?, cert_level = ?, cert_number = ?, phone = ?, is_active = ?, employment_type = ?, company_name = ?, updated_at = now() WHERE id = ?`,
    [name, role, certLevel || null, certNumber || null, phone || null, isActive !== false, employmentType || 'employee', companyName || null, req.params.id]);
  await audit(req.user!.id, 'user_update', 'user', req.params.id, { role, isActive }, req.ip);
  res.json(await db.get(`SELECT ${COLS} FROM users WHERE id = ?`, [req.params.id]));
});

/** Approve a registration (also works on a previously rejected one) and set the role. */
usersRouter.post('/:id/approve', requireRole('admin'), async (req: AuthRequest, res: Response) => {
  const role = ROLES.includes(req.body?.role) ? req.body.role : 'technician';
  const u = await db.get<any>("SELECT id, email, name FROM users WHERE id = ? AND status IN ('pending', 'rejected')", [req.params.id]);
  if (!u) return res.status(404).json({ error: 'No pending request found' });
  await db.run("UPDATE users SET status = 'approved', is_active = TRUE, role = ?, updated_at = now() WHERE id = ?", [role, u.id]);
  await notify(u.id, 'welcome', 'Your account was approved', 'You can now use the platform.', '/');
  await sendMail({ to: u.email, subject: 'Your account is approved', title: 'Your account is approved',
    html: `<p>Hello ${u.name}, an administrator approved your access. You can sign in now.</p>`, cta: { label: 'Sign in', url: `${APP_URL}/login` } });
  await audit(req.user!.id, 'user_approve', 'user', u.id, { role }, req.ip);
  res.json({ message: 'Approved' });
});

usersRouter.post('/:id/reject', requireRole('admin'), async (req: AuthRequest, res: Response) => {
  const u = await db.get<any>("SELECT id, email, name FROM users WHERE id = ? AND status = 'pending'", [req.params.id]);
  if (!u) return res.status(404).json({ error: 'No pending request found' });
  await db.run("UPDATE users SET status = 'rejected', role = 'viewer', updated_at = now() WHERE id = ?", [u.id]);
  await sendMail({ to: u.email, subject: 'Your registration', title: 'Your registration was not approved', html: `<p>Hello ${u.name}, your registration was not approved. Please contact your administrator if you think this is a mistake.</p>` }).catch(() => {});
  await audit(req.user!.id, 'user_reject', 'user', u.id, undefined, req.ip);
  res.json({ message: 'Request rejected' });
});

usersRouter.post('/:id/reactivate', requireRole('admin'), async (req: AuthRequest, res: Response) => {
  await db.run("UPDATE users SET is_active = TRUE, updated_at = now() WHERE id = ? AND status = 'approved'", [req.params.id]);
  await audit(req.user!.id, 'user_reactivate', 'user', req.params.id, undefined, req.ip);
  res.json({ message: 'User reactivated' });
});

/** Admin generates a one-time password reset link for a user (works without email set up). */
usersRouter.post('/:id/reset-link', requireRole('admin'), async (req: AuthRequest, res: Response) => {
  const u = await db.get<any>('SELECT id, email, name FROM users WHERE id = ?', [req.params.id]);
  if (!u) return res.status(404).json({ error: 'User not found' });
  const token = newToken();
  await db.run('INSERT INTO password_resets (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)', [uuidv4(), u.id, sha256(token), new Date(Date.now() + 864e5)]);
  const link = `${APP_URL}/reset-password/${token}`;
  const mail = await sendMail({ to: u.email, subject: 'Reset your password', title: 'Reset your password', html: `<p>Hello ${u.name}, an administrator sent you a password reset link. It works for 24 hours.</p>`, cta: { label: 'Choose a new password', url: link } });
  res.json({ link, emailSent: mail.sent });
});

usersRouter.delete('/:id', requireRole('admin'), async (req: AuthRequest, res: Response) => {
  if (req.params.id === req.user!.id) return res.status(400).json({ error: 'You cannot deactivate your own account' });
  await db.run('UPDATE users SET is_active = FALSE, updated_at = now() WHERE id = ?', [req.params.id]);
  await audit(req.user!.id, 'user_deactivate', 'user', req.params.id, undefined, req.ip);
  res.json({ message: 'User deactivated' });
});
