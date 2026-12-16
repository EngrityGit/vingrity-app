import { Router, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index';
import { authenticate, requireRole, AuthRequest, isManager } from '../middleware/auth';
import { privateUpload, saveFileRecord, removeFileRecord, PRIVATE_DIR } from '../lib/files';
import { audit } from '../lib/notify';

/* status helper shared with the reminder service */
export function expiryStatus(due?: string | null): { status: 'valid' | 'due_soon' | 'overdue' | 'unknown'; daysToDue: number | null } {
  if (!due) return { status: 'unknown', daysToDue: null };
  const days = Math.ceil((new Date(due + 'T23:59:59').getTime() - Date.now()) / 864e5);
  return { status: days < 0 ? 'overdue' : days <= 30 ? 'due_soon' : 'valid', daysToDue: days };
}
const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const num = (v: unknown) => (v === undefined || v === null || v === '' ? null : Number(v));

/* ═════════════ FILE DOWNLOAD (authenticated) ═════════════ */
export const filesRouter = Router();
filesRouter.use(authenticate);
filesRouter.get('/:id', async (req: AuthRequest, res: Response) => {
  const f = await db.get<any>('SELECT * FROM files WHERE id = ?', [req.params.id]);
  if (!f) return res.status(404).json({ error: 'File not found' });
  if (f.owner_user_id !== req.user!.id && !isManager(req.user)) return res.status(403).json({ error: 'You do not have permission to view this file' });
  const full = path.join(PRIVATE_DIR, f.path);
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'File missing from storage' });
  res.setHeader('Content-Type', f.mimetype);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(f.original_name)}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  fs.createReadStream(full).pipe(res);
});

/* ═════════════ EQUIPMENT ═════════════ */
export const equipmentRouter = Router();
equipmentRouter.use(authenticate);

const EQ_SELECT = `SELECT e.*, o.name AS owner_name, a.name AS assigned_name FROM equipment e
  LEFT JOIN users o ON o.id = e.owner_user_id LEFT JOIN users a ON a.id = e.assigned_user_id`;
const decorate = (r: any) => ({ ...r, cal: expiryStatus(r.cal_due_date) });

equipmentRouter.get('/', async (req: AuthRequest, res: Response) => {
  const all = isManager(req.user) && (req.query.scope as string) !== 'mine';
  const rows = all
    ? await db.all(`${EQ_SELECT} ORDER BY (e.status = 'retired'), e.cal_due_date IS NULL, e.cal_due_date`)
    : await db.all(`${EQ_SELECT} WHERE e.owner_user_id = ? OR e.assigned_user_id = ? ORDER BY e.cal_due_date IS NULL, e.cal_due_date`, [req.user!.id, req.user!.id]);
  res.json(rows.map(decorate));
});

function canEditEquipment(user: NonNullable<AuthRequest['user']>, e: any) {
  return isManager(user) || e.owner_user_id === user.id || (e.owner_user_id === null && e.created_by === user.id);
}

equipmentRouter.post('/', requireRole('admin', 'supervisor', 'technician'), async (req: AuthRequest, res: Response) => {
  const b = req.body || {};
  if (!b.name?.trim()) return res.status(400).json({ error: 'Equipment name is required' });
  const manager = isManager(req.user);
  const owner = manager ? (b.ownerUserId || null) : req.user!.id;
  const assigned = manager ? (b.assignedUserId || owner) : req.user!.id;
  const id = uuidv4();
  await db.run(`INSERT INTO equipment (id, name, category, manufacturer, model, serial_number, asset_tag, owner_user_id, assigned_user_id, status, cal_interval_days, last_cal_date, cal_due_date, notes, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, b.name.trim(), b.category || null, b.manufacturer || null, b.model || null, b.serialNumber || null, b.assetTag || null, owner, assigned,
      b.status || 'in_service', num(b.calIntervalDays), b.lastCalDate || null,
      b.calDueDate || (b.lastCalDate && b.calIntervalDays ? addDays(b.lastCalDate, Number(b.calIntervalDays)) : null), b.notes || null, req.user!.id]);
  await audit(req.user!.id, 'equipment_create', 'equipment', id);
  res.status(201).json(decorate(await db.get(`${EQ_SELECT} WHERE e.id = ?`, [id])));
});

equipmentRouter.put('/:id', async (req: AuthRequest, res: Response) => {
  const e = await db.get<any>('SELECT * FROM equipment WHERE id = ?', [req.params.id]);
  if (!e) return res.status(404).json({ error: 'Equipment not found' });
  if (!canEditEquipment(req.user!, e)) return res.status(403).json({ error: 'You can only edit your own equipment' });
  const b = req.body || {}; const manager = isManager(req.user);
  await db.run(`UPDATE equipment SET name = ?, category = ?, manufacturer = ?, model = ?, serial_number = ?, asset_tag = ?, owner_user_id = ?, assigned_user_id = ?, status = ?,
    cal_interval_days = ?, cal_due_date = ?, notes = ?, updated_at = now() WHERE id = ?`,
    [b.name, b.category || null, b.manufacturer || null, b.model || null, b.serialNumber || null, b.assetTag || null,
      manager ? (b.ownerUserId || null) : e.owner_user_id, manager ? (b.assignedUserId || null) : e.assigned_user_id,
      b.status || e.status, num(b.calIntervalDays), b.calDueDate || null, b.notes || null, req.params.id]);
  res.json(decorate(await db.get(`${EQ_SELECT} WHERE e.id = ?`, [req.params.id])));
});

equipmentRouter.delete('/:id', async (req: AuthRequest, res: Response) => {
  const e = await db.get<any>('SELECT * FROM equipment WHERE id = ?', [req.params.id]);
  if (!e) return res.status(404).json({ error: 'Equipment not found' });
  if (!canEditEquipment(req.user!, e)) return res.status(403).json({ error: 'You can only remove your own equipment' });
  await db.run("UPDATE equipment SET status = 'retired', updated_at = now() WHERE id = ?", [req.params.id]);
  res.json({ message: 'Equipment retired' });
});

equipmentRouter.get('/:id/calibrations', async (req: AuthRequest, res: Response) => {
  const e = await db.get<any>('SELECT * FROM equipment WHERE id = ?', [req.params.id]);
  if (!e) return res.status(404).json({ error: 'Equipment not found' });
  if (!isManager(req.user) && e.owner_user_id !== req.user!.id && e.assigned_user_id !== req.user!.id) return res.status(403).json({ error: 'No access' });
  res.json(await db.all(`SELECT c.*, f.original_name AS file_name FROM equipment_calibrations c LEFT JOIN files f ON f.id = c.file_id WHERE c.equipment_id = ? ORDER BY c.calibrated_on DESC`, [req.params.id]));
});

/** Record a new calibration and (optionally) upload the certificate. Updates the equipment's due date. */
equipmentRouter.post('/:id/calibrations', privateUpload.single('certificate'), async (req: AuthRequest, res: Response) => {
  const e = await db.get<any>('SELECT * FROM equipment WHERE id = ?', [req.params.id]);
  if (!e) return res.status(404).json({ error: 'Equipment not found' });
  const permitted = canEditEquipment(req.user!, e) || e.assigned_user_id === req.user!.id;
  if (!permitted) return res.status(403).json({ error: 'You can only update your own equipment' });
  const { calibratedOn, dueOn, certificateNumber, performedBy, notes } = req.body || {};
  if (!calibratedOn) return res.status(400).json({ error: 'Enter the calibration date' });
  const due = dueOn || (e.cal_interval_days ? addDays(calibratedOn, e.cal_interval_days) : null);
  const fileId = await saveFileRecord(req.file, req.user!.id);
  await db.tx(async t => {
    await t.run(`INSERT INTO equipment_calibrations (id, equipment_id, calibrated_on, due_on, certificate_number, performed_by, file_id, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [uuidv4(), e.id, calibratedOn, due, certificateNumber || null, performedBy || null, fileId, notes || null, req.user!.id]);
    await t.run('UPDATE equipment SET last_cal_date = ?, cal_due_date = ?, updated_at = now() WHERE id = ?', [calibratedOn, due, e.id]);
    await t.run("DELETE FROM reminder_log WHERE kind = 'equipment' AND entity_id = ?", [e.id]);
  });
  await audit(req.user!.id, 'calibration_record', 'equipment', e.id, { calibratedOn, due });
  res.status(201).json(decorate(await db.get(`${EQ_SELECT} WHERE e.id = ?`, [e.id])));
});

/* ═════════════ CREDENTIALS (safety tickets, certifications) ═════════════ */
export const credentialsRouter = Router();
credentialsRouter.use(authenticate);

const CRED_SELECT = `SELECT c.*, u.name AS user_name, f.original_name AS file_name FROM credentials c
  JOIN users u ON u.id = c.user_id LEFT JOIN files f ON f.id = c.file_id`;
const decCred = (r: any) => ({ ...r, expiry: expiryStatus(r.expires_on) });

credentialsRouter.get('/', async (req: AuthRequest, res: Response) => {
  const { userId } = req.query as Record<string, string>;
  const target = isManager(req.user) ? userId : req.user!.id;
  const rows = target
    ? await db.all(`${CRED_SELECT} WHERE c.user_id = ? ORDER BY c.expires_on IS NULL, c.expires_on`, [target])
    : await db.all(`${CRED_SELECT} ORDER BY c.expires_on IS NULL, c.expires_on`);
  res.json(rows.map(decCred));
});

credentialsRouter.post('/', privateUpload.single('file'), async (req: AuthRequest, res: Response) => {
  const b = req.body || {};
  if (!b.name?.trim()) return res.status(400).json({ error: 'Enter the name of the ticket or certificate' });
  const owner = isManager(req.user) && b.userId ? b.userId : req.user!.id;
  const id = uuidv4();
  await db.run(`INSERT INTO credentials (id, user_id, type, name, number, issuer, issued_on, expires_on, file_id, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, owner, b.type || 'safety_ticket', b.name.trim(), b.number || null, b.issuer || null, b.issuedOn || null, b.expiresOn || null, await saveFileRecord(req.file, owner), b.notes || null]);
  res.status(201).json(decCred(await db.get(`${CRED_SELECT} WHERE c.id = ?`, [id])));
});

credentialsRouter.put('/:id', privateUpload.single('file'), async (req: AuthRequest, res: Response) => {
  const c = await db.get<any>('SELECT * FROM credentials WHERE id = ?', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Not found' });
  if (c.user_id !== req.user!.id && !isManager(req.user)) return res.status(403).json({ error: 'You can only edit your own records' });
  const b = req.body || {};
  let fileId = c.file_id;
  if (req.file) { await removeFileRecord(c.file_id); fileId = await saveFileRecord(req.file, c.user_id); }
  await db.run(`UPDATE credentials SET type = ?, name = ?, number = ?, issuer = ?, issued_on = ?, expires_on = ?, file_id = ?, notes = ?, updated_at = now() WHERE id = ?`,
    [b.type || c.type, b.name || c.name, b.number || null, b.issuer || null, b.issuedOn || null, b.expiresOn || null, fileId, b.notes || null, c.id]);
  if ((b.expiresOn || null) !== c.expires_on) await db.run("DELETE FROM reminder_log WHERE kind = 'credential' AND entity_id = ?", [c.id]);
  res.json(decCred(await db.get(`${CRED_SELECT} WHERE c.id = ?`, [c.id])));
});

credentialsRouter.delete('/:id', async (req: AuthRequest, res: Response) => {
  const c = await db.get<any>('SELECT * FROM credentials WHERE id = ?', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Not found' });
  if (c.user_id !== req.user!.id && !isManager(req.user)) return res.status(403).json({ error: 'You can only delete your own records' });
  await db.run('DELETE FROM credentials WHERE id = ?', [c.id]);
  await removeFileRecord(c.file_id);
  res.json({ message: 'Deleted' });
});
