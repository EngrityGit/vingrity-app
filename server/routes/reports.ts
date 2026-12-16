import { Router, Response, Request } from 'express';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { db } from '../db/index';
import { authenticate, optionalAuth, requireRole, AuthRequest, isManager, canAccessJob } from '../middleware/auth';
import { notify, adminIds, audit } from '../lib/notify';
import { nextReportNumber } from '../lib/reportNumber';
import { isSignature } from './auth';

export const reportsRouter = Router();

const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => cb(null, `${uuidv4()}${path.extname(file.originalname)}`),
  }),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, /^(image\/(png|jpe?g|webp|gif)|application\/pdf)$/.test(file.mimetype)),
});

const STATUSES = ['draft', 'pending_review', 'approved', 'rejected'];
const normStatus = (s?: string) => (s === 'submitted' ? 'pending_review' : s);

/** Signatures live in their own columns. Anything that looks like a signature inside the form data is dropped, so it cannot be forged. */
const SIGNATURE_KEYS = ['authorSignatures', 'reviewerSignatures', 'supervisorSignature', 'technicianSignature', 'cwbSignature'];
function cleanData(data: unknown): Record<string, any> {
  const d: Record<string, any> = data && typeof data === 'object' && !Array.isArray(data) ? { ...(data as any) } : {};
  SIGNATURE_KEYS.forEach(k => delete d[k]);
  return d;
}
const validDate = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

const SIG_ERROR = 'Only administrators or supervisors can add the CWB supervisor signature.';

async function loadAccessible(req: AuthRequest, res: Response): Promise<any | null> {
  const report = await db.get<any>('SELECT * FROM reports WHERE id = ?', [req.params.id]);
  if (!report) { res.status(404).json({ error: 'Report not found' }); return null; }
  const u = req.user!;
  const ok = isManager(u) || report.created_by === u.id
    || (u.role === 'viewer' && report.status === 'approved')
    || (u.role === 'technician' && await canAccessJob(u, report.job_id));
  if (!ok) { res.status(403).json({ error: 'You do not have access to this report' }); return null; }
  return report;
}

/** Keep the findings table in step with the result rows in the report data. */
async function syncFindings(t: { run: typeof db.run }, reportId: string, data: Record<string, any>) {
  await t.run('DELETE FROM report_findings WHERE report_id = ?', [reportId]);
  const sets: [string, any[]][] = [['weld', data.weldRows], ['thickness', data.tmlRows], ['visual', data.vtRows], ['rail', data.railRows],
    ['profile', data.profileRows], ['conditions', data.envRows], ['dft', data.dftRows], ['adhesion', data.adhesionRows]];
  for (const [rowType, rows] of sets) {
    if (!Array.isArray(rows)) continue;
    let pos = 0;
    for (const r of rows) {
      if (!r || !Object.values(r).some(v => String(v ?? '').trim())) continue;
      const res = String(r.acceptReject || '').toLowerCase();
      await t.run('INSERT INTO report_findings (id, report_id, row_type, position, item_no, weld_id, result, indication, comments) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [uuidv4(), reportId, rowType, pos++, String(r.itemNo ?? r.tmlId ?? r.coat ?? r.stage ?? '') || null, String(r.weldId ?? r.location ?? r.activity ?? r.docType ?? '') || null, res.startsWith('accept') ? 'accept' : res.startsWith('reject') ? 'reject' : '', String(r.indication ?? r.defectType ?? '') || null, String(r.comments ?? '') || null]);
    }
  }
}

const FULL_SELECT = `SELECT r.*, j.job_number, j.title AS job_title, j.location, j.project, j.client_id,
    c.name AS client_name, u.name AS technician_name, u.cert_level, u.cert_number,
    s.name AS supervisor_name, s.cert_level AS supervisor_cert_level, s.cert_number AS supervisor_cert_number
  FROM reports r
  LEFT JOIN jobs j ON r.job_id = j.id
  LEFT JOIN clients c ON j.client_id = c.id
  LEFT JOIN users u ON r.created_by = u.id
  LEFT JOIN users s ON r.supervisor_id = s.id`;

// ── Public share link ──────────────────────────────────────────────────────
reportsRouter.get('/share/:token', optionalAuth, async (req: Request, res: Response) => {
  const report = await db.get<any>(`${FULL_SELECT} WHERE r.share_token = ? AND r.status IN ('pending_review','approved')`, [req.params.token]);
  if (!report) return res.status(404).json({ error: 'Report not found or not shared' });
  report.attachments = await db.all('SELECT * FROM attachments WHERE report_id = ? ORDER BY created_at', [report.id]);
  delete report.ai_review;
  res.json(report);
});

// ── List reports (no heavy fields) ─────────────────────────────────────────
reportsRouter.get('/', authenticate, async (req: AuthRequest, res: Response) => {
  const { jobId, type, status } = req.query as Record<string, string>;
  let query = `
    SELECT r.id, r.report_number, r.type, r.status, r.title, r.job_id, r.inspection_date, r.created_by, r.created_at, r.updated_at, r.submitted_at, r.approved_at, r.locked,
      j.job_number, j.title AS job_title, j.location, c.name AS client_name, u.name AS technician_name
    FROM reports r
    LEFT JOIN jobs j ON r.job_id = j.id
    LEFT JOIN clients c ON j.client_id = c.id
    LEFT JOIN users u ON r.created_by = u.id
    WHERE 1=1`;
  const params: (string | number)[] = [];
  if (jobId)  { query += ' AND r.job_id = ?'; params.push(jobId); }
  if (type)   { query += ' AND r.type = ?'; params.push(type); }
  if (status) { query += ' AND r.status = ?'; params.push(normStatus(status)!); }
  if (req.user!.role === 'technician') { query += ' AND (r.created_by = ? OR r.job_id IN (SELECT job_id FROM job_assignments WHERE user_id = ?))'; params.push(req.user!.id, req.user!.id); }
  if (req.user!.role === 'viewer') query += " AND r.status = 'approved'";
  query += ' ORDER BY r.created_at DESC';
  res.json(await db.all(query, params));
});

// ── Get single report ──────────────────────────────────────────────────────
reportsRouter.get('/:id', authenticate, async (req: AuthRequest, res: Response) => {
  const report = await db.get<any>(`${FULL_SELECT} WHERE r.id = ?`, [req.params.id]);
  if (!report) return res.status(404).json({ error: 'Report not found' });
  const u = req.user!;
  const ok = isManager(u) || report.created_by === u.id || (u.role === 'viewer' && report.status === 'approved') || (u.role === 'technician' && await canAccessJob(u, report.job_id));
  if (!ok) return res.status(403).json({ error: 'You do not have access to this report' });
  report.attachments = await db.all('SELECT * FROM attachments WHERE report_id = ? ORDER BY created_at', [report.id]);
  res.json(report);
});

// ── Create report (safe to repeat: clientRef stops duplicates when an offline device retries) ──
reportsRouter.post('/', authenticate, async (req: AuthRequest, res: Response) => {
  const { jobId, type, title, clientRef, technicianSignature } = req.body as Record<string, any>;
  if (!jobId || !type) return res.status(400).json({ error: 'jobId and type are required' });
  if (!['MT', 'PT', 'UT', 'VT', 'RT', 'CI', 'TPI'].includes(type)) return res.status(400).json({ error: 'Unknown report type' });
  if (req.body.supervisorSignature !== undefined) return res.status(403).json({ error: SIG_ERROR });
  if (technicianSignature && !isSignature(technicianSignature)) return res.status(400).json({ error: 'That signature could not be saved. Please sign again.' });

  if (!(await db.get('SELECT id FROM jobs WHERE id = ?', [jobId]))) return res.status(404).json({ error: 'Job not found' });
  if (req.user!.role === 'viewer') return res.status(403).json({ error: 'Your role cannot create reports' });
  if (!(await canAccessJob(req.user!, jobId))) return res.status(403).json({ error: 'You are not assigned to this job' });

  if (clientRef) {
    const dup = await db.get<any>('SELECT * FROM reports WHERE client_ref = ? AND created_by = ?', [String(clientRef), req.user!.id]);
    if (dup) return res.status(200).json(dup);
  }
  const data = cleanData(req.body.data);
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const report = await db.tx(async t => {
        const id = uuidv4();
        const reportNumber = await nextReportNumber(req.user!.name, type, data.examinationDate, t);
        await t.run(`INSERT INTO reports (id, report_number, client_ref, type, job_id, title, inspection_date, data, technician_signature, technician_signed_at, created_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?)`,
          [id, reportNumber, clientRef ? String(clientRef) : null, type, jobId, title || reportNumber, validDate(data.examinationDate), JSON.stringify(data),
           technicianSignature || null, technicianSignature ? new Date() : null, req.user!.id]);
        await syncFindings(t, id, data);
        return t.get<any>('SELECT * FROM reports WHERE id = ?', [id]);
      });
      return res.status(201).json(report);
    } catch (err: any) {
      if (err.code === '23505' && /report_number/.test(err.detail || err.constraint || '') && attempt < 3) continue; // someone took the number first
      throw err;
    }
  }
});

// ── Update report ──────────────────────────────────────────────────────────
reportsRouter.put('/:id', authenticate, async (req: AuthRequest, res: Response) => {
  const { title, technicianSignature } = req.body as Record<string, any>;
  const report = await db.get<any>('SELECT * FROM reports WHERE id = ?', [req.params.id]);
  if (!report) return res.status(404).json({ error: 'Report not found' });

  // The CWB supervisor signature can only be added through the approval action.
  if (req.body.supervisorSignature !== undefined || req.body.supervisorId !== undefined) {
    return res.status(isManager(req.user) ? 400 : 403).json({ error: isManager(req.user) ? 'Use the Approve action to add the CWB supervisor signature.' : SIG_ERROR });
  }
  if (report.locked || report.status === 'approved') return res.status(409).json({ error: 'This report is approved and locked. It cannot be changed.' });

  const isOwner = report.created_by === req.user!.id;
  const isAdmin = req.user!.role === 'admin';
  if (!isOwner && !isManager(req.user)) return res.status(403).json({ error: 'Not authorized to edit this report' });
  if (report.status === 'pending_review' && !isAdmin) return res.status(403).json({ error: 'This report is waiting for approval. Ask an administrator to send it back before editing.' });

  // Technician signature: only the author can sign their own report
  if (technicianSignature !== undefined) {
    if (!isOwner) return res.status(403).json({ error: 'Only the technician who wrote the report can add the technician signature.' });
    if (technicianSignature !== null && !isSignature(technicianSignature)) return res.status(400).json({ error: 'That signature could not be saved. Please sign again.' });
  }

  const wanted = normStatus(req.body.status);
  if (wanted && !['draft', 'pending_review'].includes(wanted)) {
    return res.status(400).json({ error: STATUSES.includes(wanted) ? 'Use the Approve or Request changes action for that.' : 'Unknown status' });
  }
  const submitting = wanted === 'pending_review' && report.status !== 'pending_review';
  const sig = technicianSignature !== undefined ? technicianSignature : report.technician_signature;
  if (submitting && !sig) return res.status(422).json({ error: 'Please add your technician signature before submitting the report.' });
  if (submitting && !isOwner) return res.status(403).json({ error: 'Only the technician who wrote the report can submit it for approval.' });

  const data = req.body.data !== undefined ? cleanData(req.body.data) : null;
  await db.tx(async t => {
    await t.run(`UPDATE reports SET title = ?, status = ?, submitted_at = ?, technician_signature = ?, technician_signed_at = ?,
        data = COALESCE(?::jsonb, data), inspection_date = COALESCE(?, inspection_date), updated_at = now() WHERE id = ?`,
      [title || report.title, wanted || report.status, submitting ? new Date() : report.submitted_at, sig,
       technicianSignature !== undefined ? (technicianSignature ? new Date() : null) : report.technician_signed_at,
       data ? JSON.stringify(data) : null, data ? validDate(data.examinationDate) : null, req.params.id]);
    if (data) await syncFindings(t, req.params.id, data);
  });

  if (submitting) {
    const who = req.user!.name;
    for (const id of (await adminIds()).filter(i => i !== req.user!.id)) await notify(id, 'report_submitted', `Report ${report.report_number} needs approval`, `${who} signed and submitted it.`, `/reports/${report.id}`);
    await audit(req.user!.id, 'report_submit', 'report', report.id, undefined, req.ip);
  }
  res.json(await db.get('SELECT * FROM reports WHERE id = ?', [req.params.id]));
});

// ── Duplicate (start a new report from this one's setup) ───────────────────
reportsRouter.post('/:id/duplicate', authenticate, async (req: AuthRequest, res: Response) => {
  const src = await loadAccessible(req, res); if (!src) return;
  if (req.user!.role === 'viewer') return res.status(403).json({ error: 'Your role cannot create reports' });
  const data = cleanData(src.data);
  for (const k of ['weldRows', 'tmlRows', 'vtRows', 'railRows', 'profileRows', 'envRows', 'dftRows', 'adhesionRows', 'tpiActivities', 'tpiConcerns', 'tpiOutcome', 'tpiDates', 'tpiHoursInspection', 'tpiHoursTravel', 'tpiHoursReporting', 'checklist', 'adhesionAgreedBy', 'adhesionAgreedDate', 'adhesionFracture', 'replicaGrade', 'replicaReading', 'dullSheen', 'dustRemoved', 'waterBreak', 'solventClean', 'zincCut', 'zincBefore', 'zincAfter', 'zincRemoved', 'zincDeducted', 'shimsVerified', 'conclusion', 'reportNumber', 'examinationDate',
    ]) delete data[k];
  data.conclusionAuto = true; data.examinationDate = new Date().toISOString().slice(0, 10);
  const report = await db.tx(async t => {
    const id = uuidv4(); const number = await nextReportNumber(req.user!.name, src.type, data.examinationDate, t);
    await t.run('INSERT INTO reports (id, report_number, type, job_id, title, inspection_date, data, created_by) VALUES (?, ?, ?, ?, ?, ?, ?::jsonb, ?)',
      [id, number, src.type, src.job_id, number, data.examinationDate, JSON.stringify(data), req.user!.id]);
    return t.get<any>('SELECT * FROM reports WHERE id = ?', [id]);
  });
  res.status(201).json(report);
});

// ── Share link ─────────────────────────────────────────────────────────────
reportsRouter.post('/:id/share', authenticate, async (req: AuthRequest, res: Response) => {
  const rep = await loadAccessible(req, res); if (!rep) return;
  if (!isManager(req.user) && rep.created_by !== req.user!.id) return res.status(403).json({ error: 'Only the author or a supervisor can share a report' });
  const token = uuidv4().replace(/-/g, '');
  await db.run('UPDATE reports SET share_token = ?, updated_at = now() WHERE id = ?', [token, req.params.id]);
  res.json({ token, url: `/share/${token}` });
});

// ── Approve: the only way a CWB supervisor signature is added. Locks the report. ──
reportsRouter.post('/:id/approve', authenticate, requireRole('admin', 'supervisor'), async (req: AuthRequest, res: Response) => {
  const rep = await db.get<any>('SELECT * FROM reports WHERE id = ?', [req.params.id]);
  if (!rep) return res.status(404).json({ error: 'Report not found' });
  if (rep.status !== 'pending_review') return res.status(422).json({ error: 'Only reports that are waiting for approval can be approved.' });
  if (!rep.technician_signature) return res.status(422).json({ error: 'The technician has not signed this report yet.' });

  const me = await db.get<any>('SELECT name, cert_level, cert_number, saved_signature FROM users WHERE id = ?', [req.user!.id]);
  let signature: string | null = req.body?.supervisorSignature || null;
  if (!signature && req.body?.useSaved) signature = me?.saved_signature || null;
  if (!signature) return res.status(422).json({ error: 'Please add your CWB supervisor signature to approve this report.' });
  if (!isSignature(signature)) return res.status(400).json({ error: 'That signature could not be saved. Please sign again.' });
  if (req.body?.saveSignature) await db.run('UPDATE users SET saved_signature = ? WHERE id = ?', [signature, req.user!.id]);

  await db.run(`UPDATE reports SET status = 'approved', locked = TRUE, supervisor_signature = ?, supervisor_signed_at = now(), supervisor_id = ?,
      approved_at = now(), reviewed_at = now(), review_comment = NULL,
      data = data || jsonb_build_object('supervisorName', ?::text, 'supervisorCert', ?::text, 'supervisorReg', ?::text),
      updated_at = now() WHERE id = ?`,
    [signature, req.user!.id, me?.name || '', me?.cert_level || '', me?.cert_number || '', req.params.id]);
  await notify(rep.created_by, 'report_approved', `Report ${rep.report_number} approved`, `Signed by ${me?.name}.`, `/reports/${req.params.id}`);
  await audit(req.user!.id, 'report_approve', 'report', req.params.id, undefined, req.ip);
  res.json({ message: 'Report approved and locked' });
});

reportsRouter.post('/:id/reject', authenticate, requireRole('admin', 'supervisor'), async (req: AuthRequest, res: Response) => {
  const rep = await db.get<any>('SELECT report_number, created_by, status FROM reports WHERE id = ?', [req.params.id]);
  if (!rep) return res.status(404).json({ error: 'Report not found' });
  if (rep.status !== 'pending_review') return res.status(422).json({ error: 'Only reports that are waiting for approval can be sent back.' });
  const comment = String(req.body?.comment || '').slice(0, 1000) || null;
  await db.run("UPDATE reports SET status = 'rejected', review_comment = ?, reviewed_at = now(), updated_at = now() WHERE id = ?", [comment, req.params.id]);
  await notify(rep.created_by, 'report_rejected', `Report ${rep.report_number} needs changes`, comment || undefined, `/reports/${req.params.id}`);
  await audit(req.user!.id, 'report_reject', 'report', req.params.id, undefined, req.ip);
  res.json({ message: 'Report sent back' });
});

// ── Upload attachments (client refs make retries safe) ─────────────────────
reportsRouter.post('/:id/attachments', authenticate, upload.array('files', 20), async (req: AuthRequest, res: Response) => {
  const rep = await loadAccessible(req, res); if (!rep) return;
  if (rep.locked) return res.status(409).json({ error: 'This report is approved and locked.' });
  const files = req.files as Express.Multer.File[] | undefined;
  if (!files?.length) return res.status(400).json({ error: 'No supported files were uploaded (images or PDF only)' });
  let refs: string[] = [];
  try { refs = JSON.parse(req.body.clientRefs || '[]'); } catch { refs = []; }
  let captions: string[] = [];
  try { captions = JSON.parse(req.body.captions || '[]'); } catch { captions = []; }

  const saved: any[] = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i]; const ref = refs[i] ? String(refs[i]) : null; const caption = captions[i] ? String(captions[i]) : '';
    const id = uuidv4();
    const ins = await db.get<{ id: string }>(`INSERT INTO attachments (id, report_id, client_ref, filename, original_name, mimetype, size, url, caption, uploaded_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (report_id, client_ref) DO NOTHING RETURNING id`,
      [id, req.params.id, ref, f.filename, f.originalname, f.mimetype, f.size, `/uploads/${f.filename}`, caption, req.user!.id]);
    if (ins) saved.push({ id, clientRef: ref, url: `/uploads/${f.filename}`, originalName: f.originalname, mimetype: f.mimetype, size: f.size, caption });
    else {
      try { fs.unlinkSync(path.join(UPLOADS_DIR, f.filename)); } catch { /* ignore */ }
      const existing = await db.get<any>('SELECT * FROM attachments WHERE report_id = ? AND client_ref = ?', [req.params.id, ref]);
      saved.push({ id: existing.id, clientRef: ref, url: existing.url, originalName: existing.original_name, mimetype: existing.mimetype, size: existing.size, caption: existing.caption || '' });
    }
  }
  res.json(saved);
});

reportsRouter.patch('/:id/attachments/:attachmentId', authenticate, async (req: AuthRequest, res: Response) => {
  const rep = await loadAccessible(req, res); if (!rep) return;
  if (rep.locked) return res.status(409).json({ error: 'This report is approved and locked.' });
  const att = await db.get('SELECT 1 FROM attachments WHERE id = ? AND report_id = ?', [req.params.attachmentId, req.params.id]);
  if (!att) return res.status(404).json({ error: 'Attachment not found' });
  await db.run('UPDATE attachments SET caption = ? WHERE id = ?', [String(req.body?.caption ?? ''), req.params.attachmentId]);
  res.json({ message: 'Caption updated' });
});

reportsRouter.delete('/:id/attachments/:attachmentId', authenticate, async (req: AuthRequest, res: Response) => {
  const rep = await loadAccessible(req, res); if (!rep) return;
  if (rep.locked) return res.status(409).json({ error: 'This report is approved and locked.' });
  const att = await db.get<any>('SELECT * FROM attachments WHERE id = ? AND report_id = ?', [req.params.attachmentId, req.params.id]);
  if (!att) return res.status(404).json({ error: 'Attachment not found' });
  const filePath = path.join(UPLOADS_DIR, att.filename as string);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  await db.run('DELETE FROM attachments WHERE id = ?', [req.params.attachmentId]);
  res.json({ message: 'Attachment deleted' });
});

// ── Delete report ──────────────────────────────────────────────────────────
reportsRouter.delete('/:id', authenticate, requireRole('admin', 'supervisor'), async (req: AuthRequest, res: Response) => {
  const rep = await db.get<any>('SELECT status FROM reports WHERE id = ?', [req.params.id]);
  if (rep?.status === 'approved' && req.user!.role !== 'admin') return res.status(403).json({ error: 'Only an administrator can delete an approved report.' });
  const atts = await db.all<{ filename: string }>('SELECT filename FROM attachments WHERE report_id = ?', [req.params.id]);
  atts.forEach(a => { const fp = path.join(UPLOADS_DIR, a.filename); if (fs.existsSync(fp)) fs.unlinkSync(fp); });
  await db.run('DELETE FROM reports WHERE id = ?', [req.params.id]);   // attachments and findings cascade
  await audit(req.user!.id, 'report_delete', 'report', req.params.id, undefined, req.ip);
  res.json({ message: 'Report deleted' });
});
