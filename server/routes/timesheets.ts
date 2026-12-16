import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index';
import { authenticate, AuthRequest, isManager, canAccessJob } from '../middleware/auth';
import { notify, audit } from '../lib/notify';
import { initialsOf } from '../lib/reportNumber';
import { isSignature } from './auth';

/**
 * Timesheets. One timesheet per technician, per job, per day. The time on it comes from
 * clock-in / clock-out entries (or manual entries for a forgotten clock-in). Extras and signatures
 * live on the sheet. It is a separate record from the inspection reports.
 */
export const timesheetsRouter = Router();
timesheetsRouter.use(authenticate);
timesheetsRouter.use((req: AuthRequest, res, next) => (req.user!.role === 'viewer' ? res.status(403).json({ error: 'Your role does not use timesheets' }) : next()));

/** Work beyond this many hours in one day is shown as overtime. Change it here if your policy is different. */
export const OT_AFTER_HOURS = 8;
const MAX_ENTRY_HOURS = 24;
const ENTRY_TYPES = ['work', 'travel', 'standby'];
/** Plain-text extras kept in timesheets.data. Anything else is dropped. */
const DATA_KEYS = ['location', 'scope', 'po', 'tech2Name', 'notes', 'workDescription', 'perDiem', 'lodging', 'vehicle', 'kms'];
/** Table-style extras: each is a list of rows with these text columns. */
const LIST_KEYS: Record<string, string[]> = {
  equipment: ['item', 'qty', 'unit', 'comments'], rtFilm: ['description', 'size', 'amount', 'total'],
  hazards: ['task', 'hazard', 'priority', 'plan'], crew: ['name', 'initials'],
};
const FLHA_KEYS = ['equipmentChecklist', 'monitoring', 'transportDocs', 'barricades', 'conflicting', 'excavationEntry', 'backSloped', 'shored', 'overhead', 'ladder', 'scaffolding', 'timeConstraints', 'physical', 'atmosphere', 'confinedSpace', 'slipsTrips'];

/** Cleans what the app sends for timesheets.data: known keys only, short text, capped row counts. */
function cleanData(input: any, current: any) {
  const out: any = {};
  for (const k of DATA_KEYS) if (input[k] !== undefined) out[k] = text(input[k]);
  for (const [k, cols] of Object.entries(LIST_KEYS)) {
    if (!Array.isArray(input[k])) continue;
    out[k] = input[k].slice(0, 40).map((r: any) => Object.fromEntries(cols.map(c => [c, text(r?.[c], 300)]))).filter((r: any) => Object.values(r).some(v => v));
  }
  if (input.flha && typeof input.flha === 'object') out.flha = Object.fromEntries(FLHA_KEYS.filter(k => input.flha[k] === 'A' || input.flha[k] === 'NA').map(k => [k, input.flha[k]]));
  return out;
}

const validDate = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const parseTime = (v: unknown): Date | null => { if (!v) return null; const d = new Date(String(v)); return isNaN(+d) ? null : d; };
const text = (v: unknown, max = 2000) => String(v ?? '').trim().slice(0, max);

const MINUTES = (type: string) => `(SELECT COALESCE(SUM(GREATEST(0, (EXTRACT(EPOCH FROM (e.ended_at - e.started_at)) / 60)::int - e.break_minutes)), 0)::int
    FROM time_entries e WHERE e.timesheet_id = t.id AND e.ended_at IS NOT NULL AND e.entry_type = '${type}')`;

const SHEET_SELECT = `SELECT t.*, j.job_number, j.title AS job_title, j.location, j.project, j.po_number, j.status AS job_status, c.name AS client_name,
    u.name AS technician_name, u.cert_level, u.cert_number, a.name AS approver_name,
    ${MINUTES('work')} AS work_minutes, ${MINUTES('travel')} AS travel_minutes, ${MINUTES('standby')} AS standby_minutes,
    EXISTS (SELECT 1 FROM time_entries e WHERE e.timesheet_id = t.id AND e.ended_at IS NULL) AS running
  FROM timesheets t
  LEFT JOIN jobs j ON j.id = t.job_id
  LEFT JOIN clients c ON c.id = j.client_id
  LEFT JOIN users u ON u.id = t.user_id
  LEFT JOIN users a ON a.id = t.approved_by`;

function withTotals(row: any) {
  const work = row.work_minutes || 0;
  row.totals = { workMinutes: work, regularMinutes: Math.min(work, OT_AFTER_HOURS * 60), overtimeMinutes: Math.max(0, work - OT_AFTER_HOURS * 60),
    travelMinutes: row.travel_minutes || 0, standbyMinutes: row.standby_minutes || 0, totalMinutes: work + (row.travel_minutes || 0) + (row.standby_minutes || 0), otAfterHours: OT_AFTER_HOURS };
  return row;
}

const ENTRY_SELECT = `SELECT e.*, CASE WHEN e.ended_at IS NULL THEN NULL
    ELSE GREATEST(0, (EXTRACT(EPOCH FROM (e.ended_at - e.started_at)) / 60)::int - e.break_minutes) END AS minutes
  FROM time_entries e`;

const entriesOf = (sheetId: string) => db.all<any>(`${ENTRY_SELECT} WHERE e.timesheet_id = ? ORDER BY e.started_at`, [sheetId]);
const loadSheet = async (id: string) => { const r = await db.get<any>(`${SHEET_SELECT} WHERE t.id = ?`, [id]); return r ? withTotals(r) : undefined; };

async function managerIds(): Promise<string[]> {
  return (await db.all<{ id: string }>("SELECT id FROM users WHERE role IN ('admin', 'supervisor') AND is_active = TRUE AND status = 'approved'")).map(r => r.id);
}

/** Sheet number: TT-MMDDYY-INITIALS-NN, e.g. TT-110926-GB-01 (matches the field timesheet template). */
async function nextSheetNumber(name: string, dateIso: string, t: { all: typeof db.all }): Promise<string> {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateIso)!;
  const prefix = `TT-${m[2]}${m[3]}${m[1].slice(2)}-${initialsOf(name)}-`;
  const rows = await t.all<{ sheet_number: string }>('SELECT sheet_number FROM timesheets WHERE sheet_number LIKE ?', [`${prefix}%`]);
  let max = 0; const re = new RegExp(`^${prefix}(\\d+)$`);
  for (const r of rows) { const mm = re.exec(r.sheet_number); if (mm) max = Math.max(max, parseInt(mm[1], 10)); }
  return `${prefix}${String(max + 1).padStart(2, '0')}`;
}

type Q = { get: typeof db.get; all: typeof db.all; run: typeof db.run };

/** The technician's sheet for this job and day. Created the first time it is needed. */
async function getOrCreateSheet(t: Q, user: { id: string; name: string }, jobId: string, workDate: string): Promise<any> {
  const find = () => t.get<any>('SELECT * FROM timesheets WHERE job_id = ? AND user_id = ? AND work_date = ?::date', [jobId, user.id, workDate]);
  const have = await find(); if (have) return have;
  const id = uuidv4();
  await t.run(`INSERT INTO timesheets (id, sheet_number, job_id, user_id, work_date) VALUES (?, ?, ?, ?, ?::date)
    ON CONFLICT (job_id, user_id, work_date) DO NOTHING`, [id, await nextSheetNumber(user.name, workDate, t), jobId, user.id, workDate]);
  return find();
}

const lockedMessage = (s: any) => s.status === 'approved' || s.locked
  ? `The timesheet for ${s.work_date} is approved and locked.`
  : `The timesheet for ${s.work_date} is waiting for approval. Ask a supervisor to send it back before adding time.`;
const canEditSheet = (s: any, u: { id: string; role: string }) => !s.locked && s.status !== 'approved' && (s.user_id === u.id ? s.status === 'draft' || s.status === 'rejected' : u.role === 'admin');

/** Checks shared by clock-out, manual entries and edits. Returns an error message, or null when the times are acceptable. */
async function checkTimes(userId: string, entryId: string | null, start: Date, end: Date | null, breakMin: number): Promise<string | null> {
  if (end) {
    if (+end <= +start) return 'The end time must be after the start time.';
    if (+end > Date.now() + 5 * 60_000) return 'The end time is in the future.';
    if (+end - +start > MAX_ENTRY_HOURS * 3600_000) return `That is longer than ${MAX_ENTRY_HOURS} hours. Set the end time to when you actually finished.`;
    if (breakMin * 60_000 >= +end - +start) return 'The break is as long as the whole entry.';
  }
  if (+start > Date.now() + 5 * 60_000) return 'The start time is in the future.';
  const clash = await db.get<any>(`SELECT j.job_number FROM time_entries e JOIN jobs j ON j.id = e.job_id
    WHERE e.user_id = ? AND (?::uuid IS NULL OR e.id <> ?::uuid) AND e.started_at < COALESCE(?::timestamptz, 'infinity'::timestamptz) AND COALESCE(e.ended_at, 'infinity'::timestamptz) > ?::timestamptz LIMIT 1`,
    [userId, entryId, entryId, end ? end.toISOString() : null, start.toISOString()]);
  return clash ? `That overlaps other time you recorded (${clash.job_number}). You can only be on one job at a time.` : null;
}

const asBreak = (v: unknown) => Math.max(0, Math.min(600, Math.round(Number(v) || 0)));

// ── Who is on the clock right now ──────────────────────────────────────────
timesheetsRouter.get('/active', async (req: AuthRequest, res: Response) => {
  const e = await db.get<any>(`SELECT e.id, e.timesheet_id, e.job_id, e.client_ref, e.entry_type, e.started_at, e.break_minutes, e.note, j.job_number, j.title AS job_title, c.name AS client_name
    FROM time_entries e JOIN jobs j ON j.id = e.job_id LEFT JOIN clients c ON c.id = j.client_id WHERE e.user_id = ? AND e.ended_at IS NULL`, [req.user!.id]);
  res.json({ active: e || null, now: new Date().toISOString() });
});

// ── Clock in (safe to repeat: clientRef is made on the device) ─────────────
timesheetsRouter.post('/clock-in', async (req: AuthRequest, res: Response) => {
  const b = req.body || {}; const u = req.user!;
  const entryType = ENTRY_TYPES.includes(b.entryType) ? b.entryType : 'work';
  const clientRef = b.clientRef ? text(b.clientRef, 80) : null;
  if (clientRef) {
    const dup = await db.get<any>('SELECT * FROM time_entries WHERE client_ref = ? AND user_id = ?', [clientRef, u.id]);
    if (dup) return res.json({ entry: dup, sheetId: dup.timesheet_id });
  }
  if (!b.jobId) return res.status(400).json({ error: 'Choose a job first' });
  const job = await db.get<any>('SELECT id, job_number, status FROM jobs WHERE id = ?', [b.jobId]);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  if (job.status === 'archived') return res.status(409).json({ error: 'This job is archived' });
  if (!(await canAccessJob(u, job.id))) return res.status(403).json({ error: 'You are not assigned to this job' });

  const started = parseTime(b.startedAt) || new Date();
  if (+started > Date.now() + 5 * 60_000) return res.status(422).json({ error: 'The start time is in the future.' });
  if (+started < Date.now() - 7 * 86400_000) return res.status(422).json({ error: 'That start time is more than a week ago. Add it as a manual entry instead.' });
  const running = await db.get<any>('SELECT j.job_number FROM time_entries e JOIN jobs j ON j.id = e.job_id WHERE e.user_id = ? AND e.ended_at IS NULL', [u.id]);
  if (running) return res.status(409).json({ error: `You are already on the clock for ${running.job_number}. End that first.` });
  const clash = await checkTimes(u.id, null, started, null, 0);
  if (clash) return res.status(409).json({ error: clash });

  const workDate = validDate(b.workDate) || started.toISOString().slice(0, 10);
  try {
    const out = await db.tx(async t => {
      const sheet = await getOrCreateSheet(t, u, job.id, workDate);
      if (!canEditSheet(sheet, u)) throw Object.assign(new Error(lockedMessage(sheet)), { http: 409 });
      const id = uuidv4();
      await t.run(`INSERT INTO time_entries (id, timesheet_id, job_id, user_id, client_ref, entry_type, started_at, note, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'clock')`,
        [id, sheet.id, job.id, u.id, clientRef, entryType, started.toISOString(), text(b.note, 500) || null]);
      return { entry: await t.get<any>('SELECT * FROM time_entries WHERE id = ?', [id]), sheetId: sheet.id };
    });
    res.status(201).json(out);
  } catch (e: any) {
    if (e.http) return res.status(e.http).json({ error: e.message });
    if (e.code === '23505') return res.status(409).json({ error: 'You are already on the clock.' });
    throw e;
  }
});

// ── Clock out ──────────────────────────────────────────────────────────────
timesheetsRouter.post('/clock-out', async (req: AuthRequest, res: Response) => {
  const b = req.body || {}; const u = req.user!;
  const clientRef = b.clientRef ? text(b.clientRef, 80) : null;
  const entry = clientRef
    ? await db.get<any>('SELECT * FROM time_entries WHERE client_ref = ? AND user_id = ?', [clientRef, u.id])
    : await db.get<any>('SELECT * FROM time_entries WHERE user_id = ? AND ended_at IS NULL', [u.id]);
  if (!entry) return res.status(404).json({ error: 'You are not on the clock.' });
  if (entry.ended_at) return res.json({ entry, sheetId: entry.timesheet_id });   // already done (a repeated request)

  const ended = parseTime(b.endedAt) || new Date(); const brk = asBreak(b.breakMinutes);
  const problem = await checkTimes(u.id, entry.id, new Date(entry.started_at), ended, brk);
  if (problem) return res.status(422).json({ error: problem });
  await db.run('UPDATE time_entries SET ended_at = ?, break_minutes = ?, note = COALESCE(?, note), updated_at = now() WHERE id = ?',
    [ended.toISOString(), brk, text(b.note, 500) || null, entry.id]);
  await db.run('UPDATE timesheets SET updated_at = now() WHERE id = ?', [entry.timesheet_id]);
  res.json({ entry: await db.get('SELECT * FROM time_entries WHERE id = ?', [entry.id]), sheetId: entry.timesheet_id });
});

// ── List ───────────────────────────────────────────────────────────────────
timesheetsRouter.get('/', async (req: AuthRequest, res: Response) => {
  const { jobId, status, userId, from, to } = req.query as Record<string, string>;
  const where: string[] = []; const params: any[] = [];
  if (!isManager(req.user)) { where.push('t.user_id = ?'); params.push(req.user!.id); }
  else if (userId) { where.push('t.user_id = ?'); params.push(userId); }
  if (jobId) { where.push('t.job_id = ?'); params.push(jobId); }
  if (status) { where.push('t.status = ?'); params.push(status === 'submitted' ? 'pending_review' : status); }
  if (validDate(from)) { where.push('t.work_date >= ?::date'); params.push(from); }
  if (validDate(to)) { where.push('t.work_date <= ?::date'); params.push(to); }
  const rows = await db.all<any>(`${SHEET_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY t.work_date DESC, t.created_at DESC LIMIT 500`, params);
  res.json(rows.map(r => { delete r.technician_signature; delete r.client_signature; return withTotals(r); }));
});

// ── Start a sheet by hand (for a day when the clock was not used) ──────────
timesheetsRouter.post('/', async (req: AuthRequest, res: Response) => {
  const b = req.body || {}; const u = req.user!;
  const workDate = validDate(b.workDate); if (!b.jobId || !workDate) return res.status(400).json({ error: 'Choose a job and a date' });
  const job = await db.get<any>('SELECT id, status FROM jobs WHERE id = ?', [b.jobId]);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  if (!(await canAccessJob(u, job.id))) return res.status(403).json({ error: 'You are not assigned to this job' });
  if (workDate > new Date(Date.now() + 86400_000).toISOString().slice(0, 10)) return res.status(422).json({ error: 'That date is in the future.' });
  const sheet = await db.tx(t => getOrCreateSheet(t, u, job.id, workDate));
  res.status(201).json({ id: sheet.id });
});

// ── One sheet, with its entries and the reports written for that job and day ─
timesheetsRouter.get('/:id', async (req: AuthRequest, res: Response) => {
  const sheet = await loadSheet(req.params.id);
  if (!sheet) return res.status(404).json({ error: 'Timesheet not found' });
  if (sheet.user_id !== req.user!.id && !isManager(req.user)) return res.status(403).json({ error: 'You do not have access to this timesheet' });
  sheet.entries = await entriesOf(sheet.id);
  sheet.reports = await db.all(`SELECT r.id, r.report_number, r.type, r.status, r.data->>'clientPO' AS client_po FROM reports r
    WHERE r.job_id = ? AND r.created_by = ? AND (r.inspection_date = ?::date OR (r.inspection_date IS NULL AND r.created_at::date = ?::date)) ORDER BY r.created_at`,
    [sheet.job_id, sheet.user_id, sheet.work_date, sheet.work_date]);
  sheet.canEdit = canEditSheet(sheet, req.user!);
  res.json(sheet);
});

// ── Update extras and signatures ───────────────────────────────────────────
timesheetsRouter.put('/:id', async (req: AuthRequest, res: Response) => {
  const sheet = await db.get<any>('SELECT * FROM timesheets WHERE id = ?', [req.params.id]);
  if (!sheet) return res.status(404).json({ error: 'Timesheet not found' });
  const u = req.user!;
  if (!canEditSheet(sheet, u)) return res.status(sheet.user_id === u.id || isManager(u) ? 409 : 403).json({ error: sheet.user_id === u.id || isManager(u) ? lockedMessage(sheet) : 'You do not have access to this timesheet' });
  const b = req.body || {};

  let data = sheet.data || {};
  if (b.data && typeof b.data === 'object') data = cleanData(b.data, data);

  let tech = sheet.technician_signature, techAt = sheet.technician_signed_at;
  if (b.technicianSignature !== undefined) {
    if (sheet.user_id !== u.id) return res.status(403).json({ error: 'Only the technician can sign their own timesheet.' });
    if (b.technicianSignature !== null && !isSignature(b.technicianSignature)) return res.status(400).json({ error: 'That signature could not be saved. Please sign again.' });
    tech = b.technicianSignature; techAt = tech ? new Date() : null;
  }
  let client = sheet.client_signature, clientAt = sheet.client_signed_at;
  if (b.clientSignature !== undefined) {
    if (b.clientSignature !== null && !isSignature(b.clientSignature)) return res.status(400).json({ error: 'That signature could not be saved. Please sign again.' });
    client = b.clientSignature; clientAt = client ? new Date() : null;
  }
  const rep = b.clientRepName !== undefined ? text(b.clientRepName, 120) || null : sheet.client_rep_name;
  await db.run(`UPDATE timesheets SET data = ?::jsonb, technician_signature = ?, technician_signed_at = ?, client_signature = ?, client_signed_at = ?, client_rep_name = ?, updated_at = now() WHERE id = ?`,
    [JSON.stringify(data), tech, techAt, client, clientAt, rep, sheet.id]);
  res.json({ message: 'Saved' });
});

// ── Entries on a sheet (forgotten clock-in, corrections) ───────────────────
function entryBody(b: any, current?: any) {
  const start = b.startedAt !== undefined ? parseTime(b.startedAt) : new Date(current.started_at);
  const end = b.endedAt !== undefined ? parseTime(b.endedAt) : current ? (current.ended_at ? new Date(current.ended_at) : null) : null;
  const brk = b.breakMinutes !== undefined ? asBreak(b.breakMinutes) : current?.break_minutes || 0;
  const type = b.entryType !== undefined ? (ENTRY_TYPES.includes(b.entryType) ? b.entryType : null) : current?.entry_type || 'work';
  const note = b.note !== undefined ? text(b.note, 500) || null : current?.note || null;
  return { start, end, brk, type, note };
}

timesheetsRouter.post('/:id/entries', async (req: AuthRequest, res: Response) => {
  const sheet = await db.get<any>('SELECT * FROM timesheets WHERE id = ?', [req.params.id]);
  if (!sheet) return res.status(404).json({ error: 'Timesheet not found' });
  if (sheet.user_id !== req.user!.id) return res.status(403).json({ error: 'You can only add time to your own timesheet' });
  if (!canEditSheet(sheet, req.user!)) return res.status(409).json({ error: lockedMessage(sheet) });
  const e = entryBody(req.body || {}, { started_at: new Date(), entry_type: 'work' });
  if (!e.start || !e.end || !e.type) return res.status(400).json({ error: 'Enter a start time and an end time' });
  const problem = await checkTimes(sheet.user_id, null, e.start, e.end, e.brk);
  if (problem) return res.status(422).json({ error: problem });
  const id = uuidv4();
  await db.run(`INSERT INTO time_entries (id, timesheet_id, job_id, user_id, entry_type, started_at, ended_at, break_minutes, note, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual')`,
    [id, sheet.id, sheet.job_id, sheet.user_id, e.type, e.start.toISOString(), e.end.toISOString(), e.brk, e.note]);
  await db.run('UPDATE timesheets SET updated_at = now() WHERE id = ?', [sheet.id]);
  res.status(201).json(await db.get('SELECT * FROM time_entries WHERE id = ?', [id]));
});

timesheetsRouter.put('/:id/entries/:entryId', async (req: AuthRequest, res: Response) => {
  const sheet = await db.get<any>('SELECT * FROM timesheets WHERE id = ?', [req.params.id]);
  const cur = await db.get<any>('SELECT * FROM time_entries WHERE id = ? AND timesheet_id = ?', [req.params.entryId, req.params.id]);
  if (!sheet || !cur) return res.status(404).json({ error: 'Entry not found' });
  if (!canEditSheet(sheet, req.user!)) return res.status(sheet.user_id === req.user!.id || isManager(req.user) ? 409 : 403).json({ error: lockedMessage(sheet) });
  const e = entryBody(req.body || {}, cur);
  if (!e.start || !e.type) return res.status(400).json({ error: 'Enter a valid start time' });
  const problem = await checkTimes(cur.user_id, cur.id, e.start, e.end, e.brk);
  if (problem) return res.status(422).json({ error: problem });
  await db.run('UPDATE time_entries SET entry_type = ?, started_at = ?, ended_at = ?, break_minutes = ?, note = ?, updated_at = now() WHERE id = ?',
    [e.type, e.start.toISOString(), e.end ? e.end.toISOString() : null, e.brk, e.note, cur.id]);
  await db.run('UPDATE timesheets SET updated_at = now() WHERE id = ?', [sheet.id]);
  res.json(await db.get('SELECT * FROM time_entries WHERE id = ?', [cur.id]));
});

timesheetsRouter.delete('/:id/entries/:entryId', async (req: AuthRequest, res: Response) => {
  const sheet = await db.get<any>('SELECT * FROM timesheets WHERE id = ?', [req.params.id]);
  if (!sheet) return res.status(404).json({ error: 'Timesheet not found' });
  if (!canEditSheet(sheet, req.user!)) return res.status(sheet.user_id === req.user!.id || isManager(req.user) ? 409 : 403).json({ error: lockedMessage(sheet) });
  await db.run('DELETE FROM time_entries WHERE id = ? AND timesheet_id = ?', [req.params.entryId, req.params.id]);
  res.json({ message: 'Entry removed' });
});

// ── Submit, approve, send back, delete ─────────────────────────────────────
timesheetsRouter.post('/:id/submit', async (req: AuthRequest, res: Response) => {
  const sheet = await loadSheet(req.params.id);
  if (!sheet) return res.status(404).json({ error: 'Timesheet not found' });
  if (sheet.user_id !== req.user!.id) return res.status(403).json({ error: 'Only the technician can submit their timesheet' });
  if (sheet.status !== 'draft' && sheet.status !== 'rejected') return res.status(409).json({ error: 'This timesheet has already been submitted.' });
  if (sheet.running) return res.status(422).json({ error: 'You are still on the clock. End your work first.' });
  if (!sheet.totals.totalMinutes) return res.status(422).json({ error: 'Add your time before submitting.' });
  if (!sheet.technician_signature) return res.status(422).json({ error: 'Please sign the timesheet before submitting.' });
  await db.run("UPDATE timesheets SET status = 'pending_review', submitted_at = now(), review_comment = NULL, updated_at = now() WHERE id = ?", [sheet.id]);
  for (const id of (await managerIds()).filter(i => i !== req.user!.id)) await notify(id, 'timesheet_submitted', `Timesheet ${sheet.sheet_number} needs approval`, `${sheet.technician_name} · ${sheet.job_number} · ${sheet.work_date}`, `/timesheets/${sheet.id}`);
  await audit(req.user!.id, 'timesheet_submit', 'timesheet', sheet.id, undefined, req.ip);
  res.json({ message: 'Submitted' });
});

timesheetsRouter.post('/:id/approve', async (req: AuthRequest, res: Response) => {
  if (!isManager(req.user)) return res.status(403).json({ error: 'Only an administrator or supervisor can approve timesheets' });
  const sheet = await db.get<any>('SELECT * FROM timesheets WHERE id = ?', [req.params.id]);
  if (!sheet) return res.status(404).json({ error: 'Timesheet not found' });
  if (sheet.status !== 'pending_review') return res.status(422).json({ error: 'Only submitted timesheets can be approved.' });
  if (sheet.user_id === req.user!.id && req.user!.role !== 'admin') return res.status(403).json({ error: 'You cannot approve your own timesheet. Ask an administrator.' });
  await db.run("UPDATE timesheets SET status = 'approved', locked = TRUE, approved_by = ?, approved_at = now(), reviewed_at = now(), review_comment = NULL, updated_at = now() WHERE id = ?", [req.user!.id, sheet.id]);
  await notify(sheet.user_id, 'timesheet_approved', `Timesheet ${sheet.sheet_number} approved`, `Approved by ${req.user!.name}.`, `/timesheets/${sheet.id}`);
  await audit(req.user!.id, 'timesheet_approve', 'timesheet', sheet.id, undefined, req.ip);
  res.json({ message: 'Approved' });
});

timesheetsRouter.post('/:id/reject', async (req: AuthRequest, res: Response) => {
  if (!isManager(req.user)) return res.status(403).json({ error: 'Only an administrator or supervisor can send a timesheet back' });
  const sheet = await db.get<any>('SELECT * FROM timesheets WHERE id = ?', [req.params.id]);
  if (!sheet) return res.status(404).json({ error: 'Timesheet not found' });
  if (sheet.status !== 'pending_review') return res.status(422).json({ error: 'Only submitted timesheets can be sent back.' });
  const comment = text(req.body?.comment, 1000) || null;
  await db.run("UPDATE timesheets SET status = 'rejected', review_comment = ?, reviewed_at = now(), updated_at = now() WHERE id = ?", [comment, sheet.id]);
  await notify(sheet.user_id, 'timesheet_rejected', `Timesheet ${sheet.sheet_number} needs changes`, comment || undefined, `/timesheets/${sheet.id}`);
  await audit(req.user!.id, 'timesheet_reject', 'timesheet', sheet.id, undefined, req.ip);
  res.json({ message: 'Sent back' });
});

timesheetsRouter.delete('/:id', async (req: AuthRequest, res: Response) => {
  const sheet = await db.get<any>('SELECT * FROM timesheets WHERE id = ?', [req.params.id]);
  if (!sheet) return res.status(404).json({ error: 'Timesheet not found' });
  const u = req.user!;
  const own = sheet.user_id === u.id && sheet.status === 'draft';
  if (!own && !(isManager(u) && (sheet.status !== 'approved' || u.role === 'admin'))) return res.status(403).json({ error: 'You cannot delete this timesheet' });
  await db.run('DELETE FROM timesheets WHERE id = ?', [sheet.id]);   // entries cascade
  await audit(u.id, 'timesheet_delete', 'timesheet', sheet.id, undefined, req.ip);
  res.json({ message: 'Timesheet deleted' });
});
