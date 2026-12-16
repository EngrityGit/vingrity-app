import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index';
import { authenticate, requireRole, AuthRequest, isManager, canAccessJob } from '../middleware/auth';
import { notify, audit } from '../lib/notify';
import { sendMail, APP_URL } from '../lib/mailer';

/* ═══════════════════════════════ CLIENTS ═══════════════════════════════ */
export const clientsRouter = Router();
clientsRouter.use(authenticate);

const clientFields = (b: any) => [
  b.name, b.clientCode || null, b.industry || null, b.website || null,
  b.contactName || null, b.contactEmail || null, b.contactPhone || null, b.billingEmail || null, b.paymentTerms || null,
  b.address || null, b.city || null, b.province || null, b.postalCode || null, b.notes || null,
];

clientsRouter.get('/', async (_req: AuthRequest, res: Response) => {
  res.json(await db.all(`SELECT c.*,
      (SELECT COUNT(*) FROM jobs j WHERE j.client_id = c.id AND j.status != 'archived') AS job_count,
      (SELECT COUNT(*) FROM jobs j WHERE j.client_id = c.id AND j.status = 'active') AS active_job_count,
      (SELECT COUNT(*) FROM client_contacts k WHERE k.client_id = c.id) AS contact_count
    FROM clients c ORDER BY c.is_active DESC, c.name`));
});

clientsRouter.get('/:id', async (req: AuthRequest, res: Response) => {
  const client = await db.get<any>('SELECT * FROM clients WHERE id = ?', [req.params.id]);
  if (!client) return res.status(404).json({ error: 'Client not found' });
  client.contacts = await db.all('SELECT * FROM client_contacts WHERE client_id = ? ORDER BY is_primary DESC, name', [req.params.id]);
  client.jobs = await db.all(`SELECT j.id, j.job_number, j.title, j.status, j.priority, j.location, j.start_date, j.end_date,
      (SELECT COUNT(*) FROM reports r WHERE r.job_id = j.id) AS reports_count
    FROM jobs j WHERE j.client_id = ? ORDER BY j.created_at DESC`, [req.params.id]);
  res.json(client);
});

clientsRouter.post('/', requireRole('admin', 'supervisor'), async (req: AuthRequest, res: Response) => {
  if (!req.body?.name?.trim()) return res.status(400).json({ error: 'Client name is required' });
  const id = uuidv4();
  await db.run(`INSERT INTO clients (id, name, client_code, industry, website, contact_name, contact_email, contact_phone, billing_email, payment_terms, address, city, province, postal_code, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [id, ...clientFields({ ...req.body, name: req.body.name.trim() })]);
  await audit(req.user!.id, 'client_create', 'client', id);
  res.status(201).json(await db.get('SELECT * FROM clients WHERE id = ?', [id]));
});

clientsRouter.put('/:id', requireRole('admin', 'supervisor'), async (req: AuthRequest, res: Response) => {
  if (!req.body?.name?.trim()) return res.status(400).json({ error: 'Client name is required' });
  await db.run(`UPDATE clients SET name = ?, client_code = ?, industry = ?, website = ?, contact_name = ?, contact_email = ?, contact_phone = ?, billing_email = ?, payment_terms = ?,
    address = ?, city = ?, province = ?, postal_code = ?, notes = ?, is_active = ?, updated_at = now() WHERE id = ?`,
    [...clientFields(req.body), req.body.isActive !== false, req.params.id]);
  res.json(await db.get('SELECT * FROM clients WHERE id = ?', [req.params.id]));
});

clientsRouter.delete('/:id', requireRole('admin'), async (req: AuthRequest, res: Response) => {
  await db.run('UPDATE clients SET is_active = FALSE, updated_at = now() WHERE id = ?', [req.params.id]);
  res.json({ message: 'Client archived' });
});

/* contacts */
clientsRouter.post('/:id/contacts', requireRole('admin', 'supervisor'), async (req: AuthRequest, res: Response) => {
  const { name, title, email, phone, isPrimary } = req.body || {};
  if (!name?.trim()) return res.status(400).json({ error: 'Contact name is required' });
  const id = uuidv4();
  if (isPrimary) await db.run('UPDATE client_contacts SET is_primary = FALSE WHERE client_id = ?', [req.params.id]);
  await db.run('INSERT INTO client_contacts (id, client_id, name, title, email, phone, is_primary) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, req.params.id, name.trim(), title || null, email || null, phone || null, !!isPrimary]);
  res.status(201).json(await db.get('SELECT * FROM client_contacts WHERE id = ?', [id]));
});

clientsRouter.put('/:id/contacts/:contactId', requireRole('admin', 'supervisor'), async (req: AuthRequest, res: Response) => {
  const { name, title, email, phone, isPrimary } = req.body || {};
  if (isPrimary) await db.run('UPDATE client_contacts SET is_primary = FALSE WHERE client_id = ?', [req.params.id]);
  await db.run('UPDATE client_contacts SET name = ?, title = ?, email = ?, phone = ?, is_primary = ? WHERE id = ? AND client_id = ?', [name, title || null, email || null, phone || null, !!isPrimary, req.params.contactId, req.params.id]);
  res.json(await db.get('SELECT * FROM client_contacts WHERE id = ?', [req.params.contactId]));
});

clientsRouter.delete('/:id/contacts/:contactId', requireRole('admin', 'supervisor'), async (req: AuthRequest, res: Response) => {
  await db.run('DELETE FROM client_contacts WHERE id = ? AND client_id = ?', [req.params.contactId, req.params.id]);
  res.json({ message: 'Contact removed' });
});

/* ═══════════════════════════════ JOBS ═══════════════════════════════ */
export const jobsRouter = Router();
jobsRouter.use(authenticate);

async function generateJobNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const last = await db.get<{ job_number: string }>('SELECT job_number FROM jobs WHERE job_number LIKE ? ORDER BY job_number DESC LIMIT 1', [`JOB-${year}-%`]);
  const n = last ? parseInt(last.job_number.split('-')[2], 10) + 1 : 1;
  return `JOB-${year}-${String(n).padStart(3, '0')}`;
}

const safeArr = (v: any) => { try { const x = typeof v === 'string' ? JSON.parse(v) : v; return Array.isArray(x) ? x : []; } catch { return []; } };

async function withAssignees(jobs: any[]): Promise<any[]> {
  if (!jobs.length) return jobs;
  const rows = await db.all<any>(`SELECT a.job_id, a.user_id, a.status, a.notes, a.assigned_at, a.responded_at, u.name, u.cert_level, u.role
    FROM job_assignments a JOIN users u ON u.id = a.user_id WHERE a.job_id = ANY(?::uuid[])`, [jobs.map(j => j.id)]);
  const by = new Map<string, any[]>();
  rows.forEach(r => { if (!by.has(r.job_id)) by.set(r.job_id, []); by.get(r.job_id)!.push(r); });
  return jobs.map(j => {
    const assignees = by.get(j.id) || [];
    return { ...j, methods: safeArr(j.methods), assigned_user_ids: assignees.map(a => a.user_id), assignees };
  });
}

const JOB_SELECT = `SELECT j.*, c.name AS client_name, c.contact_name, c.contact_email,
  (SELECT COUNT(*) FROM reports r WHERE r.job_id = j.id) AS reports_count
  FROM jobs j LEFT JOIN clients c ON c.id = j.client_id`;

jobsRouter.get('/', async (req: AuthRequest, res: Response) => {
  const { clientId, mine } = req.query as Record<string, string>;
  const where: string[] = []; const params: any[] = [];
  if ((!isManager(req.user) && req.user!.role !== 'viewer') || mine === '1') {
    where.push('(j.id IN (SELECT job_id FROM job_assignments WHERE user_id = ?) OR j.created_by = ?)'); params.push(req.user!.id, req.user!.id);
  }
  if (clientId) { where.push('j.client_id = ?'); params.push(clientId); }
  const rows = await db.all(`${JOB_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY j.created_at DESC`, params);
  res.json(await withAssignees(rows));
});

jobsRouter.get('/:id', async (req: AuthRequest, res: Response) => {
  if (!(await canAccessJob(req.user!, req.params.id))) return res.status(403).json({ error: 'You are not assigned to this job' });
  const job = await db.get<any>(`${JOB_SELECT} WHERE j.id = ?`, [req.params.id]);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  const [full] = await withAssignees([job]);
  full.reports = await db.all(`SELECT r.id, r.report_number, r.type, r.status, r.created_at, u.name AS technician_name
    FROM reports r LEFT JOIN users u ON u.id = r.created_by WHERE r.job_id = ? ORDER BY r.created_at DESC`, [req.params.id]);
  res.json(full);
});

/** Make the assignment table match the requested user list and tell new people. */
async function syncAssignments(jobId: string, userIds: string[], by: AuthRequest['user'], jobTitle: string, jobNumber: string) {
  const candidates = [...new Set(userIds)];
  const wanted = candidates.length
    ? (await db.all<{ id: string }>("SELECT id FROM users WHERE id = ANY(?::uuid[]) AND is_active = TRUE AND status = 'approved'", [candidates])).map(r => r.id) : [];
  const existing = (await db.all<{ user_id: string }>('SELECT user_id FROM job_assignments WHERE job_id = ?', [jobId])).map(r => r.user_id);
  for (const uid of wanted.filter(u => !existing.includes(u))) {
    await db.run('INSERT INTO job_assignments (id, job_id, user_id, assigned_by) VALUES (?, ?, ?, ?)', [uuidv4(), jobId, uid, by!.id]);
    await announce(uid, jobId, jobTitle, jobNumber, by!.name);
  }
  for (const uid of existing.filter(u => !wanted.includes(u))) {
    await db.run('DELETE FROM job_assignments WHERE job_id = ? AND user_id = ?', [jobId, uid]);
    await notify(uid, 'job_unassigned', `Removed from ${jobNumber}`, jobTitle, '/jobs');
  }
}

async function announce(userId: string, jobId: string, title: string, number: string, byName: string) {
  await notify(userId, 'job_assigned', `New job assigned: ${number}`, `${title} — assigned by ${byName}`, `/jobs/${jobId}`);
  const u = await db.get<any>('SELECT email, name FROM users WHERE id = ?', [userId]);
  if (u) sendMail({ to: u.email, subject: `New job assigned: ${number}`, title: 'A job was assigned to you',
    html: `<p>Hello ${u.name},</p><p><b>${number}</b> — ${title}</p><p>Assigned by ${byName}. Open the job to see the location, schedule and scope.</p>`,
    cta: { label: 'Open job', url: `${APP_URL}/jobs/${jobId}` } }).catch(() => {});
}

const jobBody = (b: any) => [
  b.title, b.clientId, b.location || null, b.project || null, b.description || null, b.scopeOfWork || null,
  b.jobType || null, JSON.stringify(Array.isArray(b.methods) ? b.methods : []), b.poNumber || null, b.contactId || null,
  b.status || 'active', b.priority || 'medium', b.startDate || null, b.endDate || null,
];

jobsRouter.post('/', requireRole('admin', 'supervisor'), async (req: AuthRequest, res: Response) => {
  const b = req.body || {};
  if (!b.title?.trim() || !b.clientId) return res.status(400).json({ error: 'A job title and client are required' });
  const id = uuidv4(); const number = await generateJobNumber();
  await db.run(`INSERT INTO jobs (id, job_number, title, client_id, location, project, description, scope_of_work, job_type, methods, po_number, contact_id, status, priority, start_date, end_date, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [id, number, ...jobBody(b), req.user!.id]);
  await syncAssignments(id, b.assignedUserIds || [], req.user, b.title, number);
  await audit(req.user!.id, 'job_create', 'job', id);
  const [job] = await withAssignees([await db.get<any>(`${JOB_SELECT} WHERE j.id = ?`, [id])]);
  res.status(201).json(job);
});

jobsRouter.put('/:id', requireRole('admin', 'supervisor'), async (req: AuthRequest, res: Response) => {
  const b = req.body || {};
  const job = await db.get<any>('SELECT * FROM jobs WHERE id = ?', [req.params.id]);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  await db.run(`UPDATE jobs SET title = ?, client_id = ?, location = ?, project = ?, description = ?, scope_of_work = ?, job_type = ?, methods = ?, po_number = ?, contact_id = ?,
    status = ?, priority = ?, start_date = ?, end_date = ?, updated_at = now() WHERE id = ?`, [...jobBody(b), req.params.id]);
  if (Array.isArray(b.assignedUserIds)) await syncAssignments(req.params.id, b.assignedUserIds, req.user, b.title, job.job_number);
  const [out] = await withAssignees([await db.get<any>(`${JOB_SELECT} WHERE j.id = ?`, [req.params.id])]);
  res.json(out);
});

/** Technician (or manager) responds to an assignment: accepted | declined | completed. */
jobsRouter.patch('/:id/assignments/:userId', async (req: AuthRequest, res: Response) => {
  const { status, notes } = req.body || {};
  if (!['assigned', 'accepted', 'declined', 'completed'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  if (req.params.userId !== req.user!.id && !isManager(req.user)) return res.status(403).json({ error: 'You can only update your own assignment' });
  const a = await db.get<any>('SELECT * FROM job_assignments WHERE job_id = ? AND user_id = ?', [req.params.id, req.params.userId]);
  if (!a) return res.status(404).json({ error: 'Assignment not found' });
  await db.run('UPDATE job_assignments SET status = ?, notes = COALESCE(?, notes), responded_at = now() WHERE id = ?', [status, notes ?? null, a.id]);
  const job = await db.get<any>('SELECT job_number, created_by FROM jobs WHERE id = ?', [req.params.id]);
  if (req.params.userId === req.user!.id && job) await notify(job.created_by, 'assignment_response', `${req.user!.name} ${status} ${job.job_number}`, notes || undefined, `/jobs/${req.params.id}`);
  res.json({ message: 'Updated' });
});

jobsRouter.delete('/:id', requireRole('admin'), async (req: AuthRequest, res: Response) => {
  await db.run("UPDATE jobs SET status = 'archived', updated_at = now() WHERE id = ?", [req.params.id]);
  res.json({ message: 'Job archived' });
});
