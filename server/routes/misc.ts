import { Router, Response } from 'express';
import { db } from '../db/index';
import { authenticate, requireRole, AuthRequest, isManager } from '../middleware/auth';
import { getCompany, setSetting, getSignupMode, DEFAULT_COMPANY } from '../lib/settings';
import { mailConfigured, APP_URL } from '../lib/mailer';
import { runReminders } from '../services/reminders';
import { audit } from '../lib/notify';

/* ═════════ settings ═════════ */
export const settingsRouter = Router();
settingsRouter.use(authenticate);
settingsRouter.get('/company', async (_req, res) => res.json(await getCompany()));
settingsRouter.put('/company', requireRole('admin'), async (req: AuthRequest, res: Response) => {
  const clean: Record<string, string> = {};
  for (const k of Object.keys(DEFAULT_COMPANY)) clean[k] = String(req.body?.[k] ?? '').slice(0, 500);
  if (!clean.name.trim()) return res.status(400).json({ error: 'Company name is required' });
  await setSetting('company', clean);
  await audit(req.user!.id, 'company_update', 'settings', 'company');
  res.json(await getCompany());
});
settingsRouter.get('/system', requireRole('admin'), async (_req, res) => res.json({
  signupMode: await getSignupMode(), mailConfigured: mailConfigured(), appUrl: APP_URL, remindersEnabled: true,
}));
settingsRouter.put('/access', requireRole('admin'), async (req: AuthRequest, res: Response) => {
  const mode = req.body?.signupMode;
  if (!['invite_only', 'request_access'].includes(mode)) return res.status(400).json({ error: 'Invalid option' });
  await setSetting('signup_mode', mode);
  res.json({ signupMode: mode });
});

/* ═════════ notifications ═════════ */
export const notificationsRouter = Router();
notificationsRouter.use(authenticate);
notificationsRouter.get('/', async (req: AuthRequest, res: Response) => {
  const items = await db.all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40', [req.user!.id]);
  const unread = (await db.get<{ c: number }>('SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND is_read = FALSE', [req.user!.id]))!.c;
  res.json({ items, unread });
});
notificationsRouter.post('/read-all', async (req: AuthRequest, res: Response) => {
  await db.run('UPDATE notifications SET is_read = TRUE WHERE user_id = ?', [req.user!.id]);
  res.json({ ok: true });
});
notificationsRouter.post('/:id/read', async (req: AuthRequest, res: Response) => {
  await db.run('UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?', [req.params.id, req.user!.id]);
  res.json({ ok: true });
});
notificationsRouter.post('/run-reminders', requireRole('admin'), async (_req, res: Response) => {
  res.json(await runReminders());
});

/* ═════════ dashboard ═════════ */
export const dashboardRouter = Router();
dashboardRouter.use(authenticate);
dashboardRouter.get('/', async (req: AuthRequest, res: Response) => {
  const u = req.user!; const manager = isManager(u);
  const n = async (sql: string, ...p: any[]) => (await db.get<{ c: number }>(sql, p))!.c;

  const mineJobsSql = '(j.id IN (SELECT job_id FROM job_assignments WHERE user_id = ?) OR j.created_by = ?)';
  const myJobs = await db.all(`SELECT j.id, j.job_number, j.title, j.status, j.priority, j.location, j.start_date, j.end_date, c.name AS client_name,
      (SELECT status FROM job_assignments a WHERE a.job_id = j.id AND a.user_id = ?) AS my_status
    FROM jobs j LEFT JOIN clients c ON c.id = j.client_id
    WHERE j.status IN ('active','draft') AND ${mineJobsSql} ORDER BY j.start_date IS NULL, j.start_date LIMIT 8`, [u.id, u.id, u.id]);

  const eqScope = manager ? '' : 'AND (e.owner_user_id = ? OR e.assigned_user_id = ?)';
  const credScope = manager ? '' : 'AND c.user_id = ?';
  const attention = {
    equipment: await db.all(`SELECT e.id, e.name, e.serial_number, e.cal_due_date AS due, COALESCE(a.name, o.name) AS holder
      FROM equipment e LEFT JOIN users a ON a.id = e.assigned_user_id LEFT JOIN users o ON o.id = e.owner_user_id
      WHERE e.status = 'in_service' AND e.cal_due_date IS NOT NULL AND e.cal_due_date <= CURRENT_DATE + 30 ${eqScope} ORDER BY e.cal_due_date LIMIT 8`, manager ? [] : [u.id, u.id]),
    credentials: await db.all(`SELECT c.id, c.name, c.expires_on AS due, us.name AS holder FROM credentials c JOIN users us ON us.id = c.user_id
      WHERE c.expires_on IS NOT NULL AND c.expires_on <= CURRENT_DATE + 30 ${credScope} ORDER BY c.expires_on LIMIT 8`, manager ? [] : [u.id]),
  };

  const reportScope = manager ? '' : 'AND r.created_by = ?';
  const rp = manager ? [] : [u.id];
  const findings = await db.get<any>(`SELECT COUNT(*) FILTER (WHERE f.result = 'accept') AS accepted, COUNT(*) FILTER (WHERE f.result = 'reject') AS rejected
    FROM report_findings f JOIN reports r ON r.id = f.report_id WHERE r.created_at >= now() - interval '90 days' ${reportScope}`, rp);

  res.json({
    role: u.role,
    stats: {
      activeJobs: manager ? await n("SELECT COUNT(*) c FROM jobs WHERE status = 'active'") : await n(`SELECT COUNT(*) c FROM jobs j WHERE j.status = 'active' AND ${mineJobsSql}`, u.id, u.id),
      draftReports: await n(`SELECT COUNT(*) c FROM reports r WHERE r.status = 'draft' ${reportScope}`, ...rp),
      awaitingReview: await n(`SELECT COUNT(*) c FROM reports r WHERE r.status = 'pending_review' ${reportScope}`, ...rp),
      approvedReports: await n(`SELECT COUNT(*) c FROM reports r WHERE r.status = 'approved' ${reportScope}`, ...rp),
      returnedReports: await n(`SELECT COUNT(*) c FROM reports r WHERE r.status = 'rejected' ${reportScope}`, ...rp),
      clients: manager ? await n('SELECT COUNT(*) c FROM clients WHERE is_active = TRUE') : undefined,
      team: manager ? await n("SELECT COUNT(*) c FROM users WHERE is_active = TRUE AND status = 'approved'") : undefined,
      pendingAccess: u.role === 'admin' ? await n("SELECT COUNT(*) c FROM users WHERE status = 'pending'") : undefined,
    },
    findings: { accepted: findings?.accepted || 0, rejected: findings?.rejected || 0 },
    myJobs,
    awaitingReview: manager ? await db.all(`SELECT r.id, r.report_number, r.type, r.submitted_at, j.job_number, u.name AS technician_name
      FROM reports r LEFT JOIN jobs j ON j.id = r.job_id LEFT JOIN users u ON u.id = r.created_by WHERE r.status = 'pending_review' ORDER BY r.submitted_at LIMIT 8`) : [],
    recentReports: await db.all(`SELECT r.id, r.report_number, r.type, r.status, r.created_at, j.title AS job_title, us.name AS technician_name
      FROM reports r LEFT JOIN jobs j ON j.id = r.job_id LEFT JOIN users us ON us.id = r.created_by WHERE TRUE ${reportScope} ORDER BY r.created_at DESC LIMIT 6`, rp),
    reportsByMonth: await db.all(`SELECT to_char(r.created_at, 'YYYY-MM') AS month, COUNT(*) AS count FROM reports r
      WHERE r.created_at >= now() - interval '6 months' ${reportScope} GROUP BY month ORDER BY month`, rp),
    attention,
  });
});
