import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth';
import { newToken, sha256 } from '../lib/secret';
import { sendMail, APP_URL, companyName, mailConfigured } from '../lib/mailer';
import { audit } from '../lib/notify';

export const invitationsRouter = Router();
invitationsRouter.use(authenticate, requireRole('admin'));

const ROLES = ['admin', 'supervisor', 'technician', 'viewer'];
const EXPIRY_DAYS = 7;

async function issue(inv: { id: string; email: string; role: string; message?: string | null }, inviter: string) {
  const token = newToken();
  await db.run('UPDATE invitations SET token_hash = ?, expires_at = ?, status = ? WHERE id = ?', [sha256(token), new Date(Date.now() + EXPIRY_DAYS * 864e5), 'pending', inv.id]);
  const link = `${APP_URL}/accept-invite/${token}`;
  const name = await companyName();
  const mail = await sendMail({
    to: inv.email,
    subject: `${inviter} invited you to ${name}`,
    title: `You have been invited to join ${name}`,
    html: `<p>${inviter} has invited you to the inspection platform as <b>${inv.role}</b>.</p>${inv.message ? `<p style="border-left:3px solid #cee7ff;padding-left:12px;color:#555">${String(inv.message).replace(/</g, '&lt;')}</p>` : ''}<p>This invitation is valid for ${EXPIRY_DAYS} days.</p>`,
    cta: { label: 'Accept invitation', url: link },
  });
  return { link, emailSent: mail.sent };
}

invitationsRouter.get('/', async (_req, res: Response) => {
  await db.run("UPDATE invitations SET status = 'expired' WHERE status = 'pending' AND expires_at < now()");
  res.json({
    mailConfigured: mailConfigured(),
    invitations: await db.all(`SELECT i.id, i.email, i.role, i.cert_level, i.employment_type, i.status, i.expires_at, i.accepted_at, i.created_at, u.name AS invited_by_name
      FROM invitations i LEFT JOIN users u ON u.id = i.invited_by ORDER BY i.created_at DESC LIMIT 200`),
  });
});

invitationsRouter.post('/', async (req: AuthRequest, res: Response) => {
  const { role = 'technician', certLevel, employmentType = 'employee', message } = req.body || {};
  const raw: string[] = Array.isArray(req.body?.emails) ? req.body.emails : [req.body?.email];
  const emails = [...new Set(raw.map(e => String(e || '').trim().toLowerCase()).filter(Boolean))];
  if (!emails.length) return res.status(400).json({ error: 'Enter at least one email address' });
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role' });

  const results: any[] = [];
  for (const email of emails) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { results.push({ email, error: 'Not a valid email address' }); continue; }
    if (await db.get('SELECT 1 FROM users WHERE lower(email) = ?', [email])) { results.push({ email, error: 'Already has an account' }); continue; }
    let inv = await db.get<any>("SELECT * FROM invitations WHERE lower(email) = ? AND status = 'pending'", [email]);
    if (inv) {
      await db.run('UPDATE invitations SET role = ?, cert_level = ?, employment_type = ?, message = ? WHERE id = ?', [role, certLevel || null, employmentType, message || null, inv.id]);
      inv = { ...inv, role, message };
    } else {
      const id = uuidv4();
      await db.run(`INSERT INTO invitations (id, email, role, cert_level, employment_type, message, token_hash, invited_by, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, now())`, [id, email, role, certLevel || null, employmentType, message || null, sha256(newToken()), req.user!.id]);
      inv = { id, email, role, message };
    }
    const { link, emailSent } = await issue(inv, req.user!.name);
    await audit(req.user!.id, 'invite', 'invitation', inv.id, { email, role }, req.ip);
    results.push({ email, id: inv.id, link, emailSent });
  }
  res.status(201).json({ results, mailConfigured: mailConfigured() });
});

invitationsRouter.post('/:id/resend', async (req: AuthRequest, res: Response) => {
  const inv = await db.get<any>("SELECT * FROM invitations WHERE id = ? AND status != 'accepted'", [req.params.id]);
  if (!inv) return res.status(404).json({ error: 'Invitation not found' });
  res.json(await issue(inv, req.user!.name));
});

invitationsRouter.delete('/:id', async (req: AuthRequest, res: Response) => {
  await db.run("UPDATE invitations SET status = 'revoked' WHERE id = ? AND status = 'pending'", [req.params.id]);
  await audit(req.user!.id, 'invite_revoke', 'invitation', req.params.id, undefined, req.ip);
  res.json({ message: 'Invitation cancelled' });
});
