import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index';
import { authenticate, requireRole, AuthRequest, isManager } from '../middleware/auth';
import { audit } from '../lib/notify';

export const libraryRouter = Router();
libraryRouter.use(authenticate);

const KINDS = ['procedure', 'examination_std', 'acceptance_std', 'client_spec'];
const METHODS = ['MT', 'PT', 'UT', 'VT', 'RT', 'CI', 'TPI'];

libraryRouter.get('/', async (req: AuthRequest, res: Response) => {
  const { kind } = req.query as Record<string, string>;
  res.json(await db.all(`SELECT l.*, c.name AS client_name FROM library_items l LEFT JOIN clients c ON c.id = l.client_id
    WHERE l.is_active = TRUE ${kind ? 'AND l.kind = ?' : ''} ORDER BY l.category, l.code`, kind ? [kind] : []));
});

function clean(b: any) {
  const methods = Array.isArray(b.methods) ? b.methods.filter((m: string) => METHODS.includes(m)) : [];
  return {
    kind: String(b.kind || ''), category: String(b.category || 'Other').trim().slice(0, 60) || 'Other', code: String(b.code || '').trim().slice(0, 200),
    title: b.title ? String(b.title).trim().slice(0, 300) : null, revision: b.revision ? String(b.revision).trim().slice(0, 30) : null,
    methods: JSON.stringify(methods), clientId: b.clientId || null,
  };
}
const DUP = "SELECT * FROM library_items WHERE kind = ? AND lower(code) = lower(?) AND COALESCE(client_id::text, '') = COALESCE(?::text, '')";

/** Anyone on staff may add standards and client specs on the fly; procedures are managed by admins and supervisors. */
libraryRouter.post('/', requireRole('admin', 'supervisor', 'technician'), async (req: AuthRequest, res: Response) => {
  const v = clean(req.body || {});
  if (!KINDS.includes(v.kind)) return res.status(400).json({ error: 'Unknown list' });
  if (!v.code) return res.status(400).json({ error: 'Enter the code or name' });
  if (v.kind === 'procedure' && !isManager(req.user)) return res.status(403).json({ error: 'Only an administrator can add procedures to the list. You can still type your own in the report.' });
  const dup = await db.get<any>(DUP, [v.kind, v.code, v.clientId]);
  if (dup) {
    if (!dup.is_active) await db.run('UPDATE library_items SET is_active = TRUE WHERE id = ?', [dup.id]);
    return res.json({ ...dup, is_active: true });
  }
  const id = uuidv4();
  await db.run('INSERT INTO library_items (id, kind, category, code, title, revision, methods, client_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [id, v.kind, v.category, v.code, v.title, v.revision, v.methods, v.clientId, req.user!.id]);
  await audit(req.user!.id, 'library_add', 'library', id, { kind: v.kind, code: v.code });
  res.status(201).json(await db.get('SELECT * FROM library_items WHERE id = ?', [id]));
});

/** Paste many at once: one per line, "CODE | description" (description optional). */
libraryRouter.post('/bulk', requireRole('admin', 'supervisor'), async (req: AuthRequest, res: Response) => {
  const { kind, category = 'Other', lines = '', methods = [], clientId = null } = req.body || {};
  if (!KINDS.includes(kind)) return res.status(400).json({ error: 'Unknown list' });
  let added = 0;
  for (const line of String(lines).split(/\r?\n/).map((l: string) => l.trim()).filter(Boolean).slice(0, 300)) {
    const [code, ...rest] = line.split('|'); const v = clean({ kind, category, code, title: rest.join('|'), methods, clientId });
    if (!v.code) continue;
    if (await db.get(DUP, [kind, v.code, v.clientId])) continue;
    await db.run('INSERT INTO library_items (id, kind, category, code, title, methods, client_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [uuidv4(), kind, v.category, v.code, v.title, v.methods, v.clientId, req.user!.id]);
    added++;
  }
  res.json({ added });
});

libraryRouter.put('/:id', requireRole('admin', 'supervisor'), async (req: AuthRequest, res: Response) => {
  const v = clean({ ...(req.body || {}), kind: req.body?.kind || 'x' });
  if (!v.code) return res.status(400).json({ error: 'Enter the code or name' });
  await db.run('UPDATE library_items SET category = ?, code = ?, title = ?, revision = ?, methods = ?, client_id = ? WHERE id = ?', [v.category, v.code, v.title, v.revision, v.methods, v.clientId, req.params.id]);
  res.json(await db.get('SELECT * FROM library_items WHERE id = ?', [req.params.id]));
});

libraryRouter.delete('/:id', requireRole('admin', 'supervisor'), async (req: AuthRequest, res: Response) => {
  await db.run('UPDATE library_items SET is_active = FALSE WHERE id = ?', [req.params.id]);
  res.json({ message: 'Removed from the list' });
});
