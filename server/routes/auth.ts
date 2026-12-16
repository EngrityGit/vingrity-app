import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index';
import { authenticate, generateToken, AuthRequest } from '../middleware/auth';
import { newToken, sha256 } from '../lib/secret';
import { sendMail, APP_URL } from '../lib/mailer';
import { notify, adminIds, audit } from '../lib/notify';
import { getCompany, getSignupMode } from '../lib/settings';

export const authRouter = Router();

const USER_COLS = `id, email, name, role, requested_role, status, cert_level, cert_number, phone, avatar, employment_type, company_name,
  must_change_password, is_active, created_at, (saved_signature IS NOT NULL) AS has_saved_signature`;

export const PENDING_MESSAGE = 'Your account is pending System Administrator approval.';

/* ── tiny in-memory rate limiter ─────────────────────────────────────────── */
const attempts = new Map<string, { n: number; first: number }>();
function limited(key: string, max = 8, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || now - a.first > windowMs) { attempts.set(key, { n: 1, first: now }); return false; }
  a.n += 1;
  return a.n > max;
}

export function passwordProblem(pw: unknown): string | null {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password must be at least 8 characters';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Password must contain at least one letter and one number';
  return null;
}
const validEmail = (e: unknown): e is string => typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

async function inviteByToken(token: string) {
  const inv = await db.get<any>(`SELECT i.*, u.name AS invited_by_name FROM invitations i
    LEFT JOIN users u ON u.id = i.invited_by WHERE i.token_hash = ?`, [sha256(token)]);
  if (!inv) return { error: 'This invitation link is not valid.' };
  if (inv.status === 'accepted') return { error: 'This invitation has already been used. Please sign in.' };
  if (inv.status === 'revoked') return { error: 'This invitation was cancelled. Please contact your administrator.' };
  if (new Date(inv.expires_at) < new Date()) return { error: 'This invitation has expired. Ask your administrator to send a new one.' };
  return { inv };
}

/* ── public config ───────────────────────────────────────────────────────── */
authRouter.get('/config', async (_req, res) => {
  const c = await getCompany();
  res.json({ signupMode: await getSignupMode(), company: { name: c.name, website: c.website } });
});

/* ── sign in ─────────────────────────────────────────────────────────────── */
authRouter.post('/login', async (req: Request, res: Response) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password) return res.status(400).json({ error: 'Enter your email and password' });
  if (limited(`login:${req.ip}:${email}`)) return res.status(429).json({ error: 'Too many attempts. Please wait 15 minutes and try again.' });

  const user = await db.get<any>('SELECT * FROM users WHERE lower(email) = ?', [email]);
  const ok = user ? await bcrypt.compare(password, user.password_hash) : await bcrypt.compare(password, '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidi');
  if (!user || !ok) return res.status(401).json({ error: 'Email or password is incorrect' });
  // Only checked after the password is right, so these messages cannot be used to discover who has an account
  if (user.status === 'pending') return res.status(403).json({ error: PENDING_MESSAGE, code: 'pending' });
  if (user.status === 'rejected') return res.status(403).json({ error: 'Your registration was not approved. Please contact your administrator.', code: 'rejected' });
  if (!user.is_active) return res.status(403).json({ error: 'This account has been deactivated. Please contact your administrator.', code: 'inactive' });

  await db.run('UPDATE users SET last_login_at = now() WHERE id = ?', [user.id]);
  await audit(user.id, 'login', 'user', user.id, undefined, req.ip);
  const token = generateToken({ id: user.id, email: user.email, name: user.name, role: user.role });
  res.json({ token, user: await db.get(`SELECT ${USER_COLS} FROM users WHERE id = ?`, [user.id]) });
});

/* ── invitation lookup ───────────────────────────────────────────────────── */
authRouter.get('/invite/:token', async (req, res) => {
  const r = await inviteByToken(req.params.token);
  if ('error' in r) return res.status(410).json({ error: r.error });
  res.json({ email: r.inv.email, role: r.inv.role, invitedBy: r.inv.invited_by_name, company: (await getCompany()).name });
});

/* ── sign up (via invitation, or request access) ─────────────────────────── */
authRouter.post('/signup', async (req: Request, res: Response) => {
  const { name, password, phone, inviteToken, certLevel, certNumber, companyName } = req.body || {};
  const employmentType = req.body?.employmentType === 'contractor' ? 'contractor' : 'employee';
  const requestedRole = ['technician', 'viewer'].includes(req.body?.requestedRole) ? req.body.requestedRole : 'technician';
  let email = String(req.body?.email || '').trim().toLowerCase();
  if (limited(`signup:${req.ip}`, 10, 60 * 60 * 1000)) return res.status(429).json({ error: 'Too many sign-up attempts. Please try again later.' });
  if (!name || String(name).trim().length < 2) return res.status(400).json({ error: 'Enter your full name' });
  const pwErr = passwordProblem(password);
  if (pwErr) return res.status(400).json({ error: pwErr });

  let role = 'viewer', status = 'pending', employment = employmentType, invId: string | null = null, level = certLevel || null, reqRole = requestedRole;
  if (inviteToken) {
    const r = await inviteByToken(String(inviteToken));
    if ('error' in r) return res.status(410).json({ error: r.error });
    email = r.inv.email.toLowerCase();
    role = r.inv.role; reqRole = r.inv.role; status = 'approved'; employment = r.inv.employment_type || 'employee'; invId = r.inv.id;
    level = level || r.inv.cert_level;
  } else {
    if ((await getSignupMode()) === 'invite_only') return res.status(403).json({ error: 'Sign-up is by invitation only. Please ask your administrator for an invite.' });
    if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid email address' });
  }
  if (await db.get('SELECT 1 FROM users WHERE lower(email) = ?', [email])) return res.status(409).json({ error: 'An account with this email already exists. Try signing in.' });

  const id = uuidv4();
  await db.run(`INSERT INTO users (id, email, password_hash, name, role, requested_role, status, cert_level, cert_number, phone, employment_type, company_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, email, await bcrypt.hash(password, 12), String(name).trim(), role, reqRole, status, level, certNumber || null, phone || null, employment, companyName || null]);

  if (invId) {
    await db.run("UPDATE invitations SET status = 'accepted', accepted_at = now() WHERE id = ?", [invId]);
    for (const a of await adminIds()) await notify(a, 'invite_accepted', `${String(name).trim()} joined the team`, email, '/team');
    await audit(id, 'signup_invite', 'user', id, { role }, req.ip);
    const token = generateToken({ id, email, name: String(name).trim(), role: role as any });
    return res.status(201).json({ status: 'approved', token, user: await db.get(`SELECT ${USER_COLS} FROM users WHERE id = ?`, [id]) });
  }

  // New requests wait for an administrator. The account cannot sign in until it is approved.
  const admins = await adminIds();
  for (const a of admins) await notify(a, 'access_request', `${String(name).trim()} requested access`, `${email} · wants to be a ${reqRole === 'viewer' ? 'client / viewer' : 'technician'}`, '/team');
  for (const a of admins) {
    const admin = await db.get<{ email: string }>('SELECT email FROM users WHERE id = ?', [a]);
    if (admin) sendMail({ to: admin.email, subject: 'New access request', title: 'New access request',
      html: `<p><b>${String(name).trim()}</b> (${email}) has asked for access. Review the request in the Users page.</p>`,
      cta: { label: 'Review request', url: `${APP_URL}/team` } }).catch(() => {});
  }
  await audit(id, 'signup_request', 'user', id, undefined, req.ip);
  res.status(202).json({ status: 'pending', message: `Thank you. ${PENDING_MESSAGE} You will receive an email once it is approved.` });
});

/* ── password reset ──────────────────────────────────────────────────────── */
authRouter.post('/forgot-password', async (req: Request, res: Response) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (limited(`forgot:${req.ip}`, 6, 60 * 60 * 1000)) return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  const user = await db.get<any>("SELECT id, name FROM users WHERE lower(email) = ? AND is_active = TRUE AND status = 'approved'", [email]);
  if (user) {
    const token = newToken();
    await db.run('INSERT INTO password_resets (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)', [uuidv4(), user.id, sha256(token), new Date(Date.now() + 60 * 60 * 1000)]);
    await sendMail({ to: email, subject: 'Reset your password', title: 'Reset your password',
      html: `<p>Hello ${user.name},</p><p>We received a request to reset your password. This link works for one hour. If you did not ask for this, you can ignore this email.</p>`,
      cta: { label: 'Choose a new password', url: `${APP_URL}/reset-password/${token}` } });
  }
  res.json({ message: 'If that email is registered, a reset link has been sent.' });
});

authRouter.post('/reset-password', async (req: Request, res: Response) => {
  const { token, password } = req.body || {};
  const pwErr = passwordProblem(password);
  if (pwErr) return res.status(400).json({ error: pwErr });
  const row = await db.get<any>('SELECT * FROM password_resets WHERE token_hash = ?', [sha256(String(token || ''))]);
  if (!row || row.used_at || new Date(row.expires_at) < new Date()) return res.status(410).json({ error: 'This reset link is no longer valid. Please request a new one.' });
  await db.run('UPDATE users SET password_hash = ?, must_change_password = FALSE, updated_at = now() WHERE id = ?', [await bcrypt.hash(password, 12), row.user_id]);
  await db.run('UPDATE password_resets SET used_at = now() WHERE id = ?', [row.id]);
  await audit(row.user_id, 'password_reset', 'user', row.user_id, undefined, req.ip);
  res.json({ message: 'Your password was updated. You can now sign in.' });
});

/* ── current user ────────────────────────────────────────────────────────── */
authRouter.get('/me', authenticate, async (req: AuthRequest, res: Response) => {
  res.json(await db.get(`SELECT ${USER_COLS} FROM users WHERE id = ?`, [req.user!.id]));
});

authRouter.put('/me', authenticate, async (req: AuthRequest, res: Response) => {
  const { name, phone, certLevel, certNumber, companyName, employmentType } = req.body || {};
  if (!name || String(name).trim().length < 2) return res.status(400).json({ error: 'Name is required' });
  await db.run(`UPDATE users SET name = ?, phone = ?, cert_level = ?, cert_number = ?, company_name = ?, employment_type = COALESCE(?, employment_type), updated_at = now() WHERE id = ?`,
    [String(name).trim(), phone || null, certLevel || null, certNumber || null, companyName || null, employmentType || null, req.user!.id]);
  res.json(await db.get(`SELECT ${USER_COLS} FROM users WHERE id = ?`, [req.user!.id]));
});

authRouter.post('/change-password', authenticate, async (req: AuthRequest, res: Response) => {
  const { currentPassword, newPassword } = req.body || {};
  const pwErr = passwordProblem(newPassword);
  if (pwErr) return res.status(400).json({ error: pwErr });
  const user = await db.get<any>('SELECT password_hash FROM users WHERE id = ?', [req.user!.id]);
  if (!(await bcrypt.compare(String(currentPassword || ''), user.password_hash))) return res.status(400).json({ error: 'Your current password is incorrect' });
  await db.run('UPDATE users SET password_hash = ?, must_change_password = FALSE, updated_at = now() WHERE id = ?', [await bcrypt.hash(newPassword, 12), req.user!.id]);
  await audit(req.user!.id, 'password_change', 'user', req.user!.id, undefined, req.ip);
  res.json({ message: 'Password changed' });
});

/* ── saved signature (one tap signing) ───────────────────────────────────── */
export const isSignature = (v: unknown): v is string => typeof v === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v) && v.length < 400_000;

authRouter.get('/signature', authenticate, async (req: AuthRequest, res: Response) => {
  const row = await db.get<{ saved_signature: string | null }>('SELECT saved_signature FROM users WHERE id = ?', [req.user!.id]);
  res.json({ signature: row?.saved_signature || null });
});
authRouter.put('/signature', authenticate, async (req: AuthRequest, res: Response) => {
  const sig = req.body?.signature;
  if (sig !== null && !isSignature(sig)) return res.status(400).json({ error: 'That signature could not be saved. Please draw it again.' });
  await db.run('UPDATE users SET saved_signature = ?, updated_at = now() WHERE id = ?', [sig, req.user!.id]);
  res.json({ ok: true });
});
