import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index';

/** Private files (certificates, tickets) – never exposed through /uploads. Served only via the authenticated /api/files route. */
export const PRIVATE_DIR = path.join(process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads'), '_private');
fs.mkdirSync(PRIVATE_DIR, { recursive: true });

const ALLOWED = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);

export const privateUpload = multer({
  storage: multer.diskStorage({
    destination: (_r, _f, cb) => cb(null, PRIVATE_DIR),
    filename: (_r, f, cb) => cb(null, `${uuidv4()}${path.extname(f.originalname).toLowerCase().slice(0, 8)}`),
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_r, f, cb) => cb(null, ALLOWED.has(f.mimetype)),
});

export async function saveFileRecord(file: Express.Multer.File | undefined, ownerId: string): Promise<string | null> {
  if (!file) return null;
  const id = uuidv4();
  await db.run('INSERT INTO files (id, owner_user_id, original_name, mimetype, size, path) VALUES (?, ?, ?, ?, ?, ?)', [id, ownerId, file.originalname, file.mimetype, file.size, file.filename]);
  return id;
}

export async function removeFileRecord(fileId: string | null | undefined) {
  if (!fileId) return;
  const f = await db.get<{ path: string }>('SELECT path FROM files WHERE id = ?', [fileId]);
  if (f) { try { fs.unlinkSync(path.join(PRIVATE_DIR, f.path)); } catch { /* already gone */ } }
  await db.run('DELETE FROM files WHERE id = ?', [fileId]);
}
