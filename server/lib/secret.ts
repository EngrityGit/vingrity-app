import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

/**
 * JWT / encryption secret.
 * - Uses JWT_SECRET from the environment when set (required in production).
 * - Otherwise generates a random secret once and keeps it in data/.secret so
 *   there is never a hard-coded default in the codebase.
 */
let cached: string | null = null;

export function getSecret(): string {
  if (cached) return cached;
  const fromEnv = process.env.JWT_SECRET;
  if (fromEnv && fromEnv.length >= 32) return (cached = fromEnv);
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set (32+ characters) when NODE_ENV=production');
  }
  const dir = path.join(process.cwd(), 'data');
  const file = path.join(dir, '.secret');
  fs.mkdirSync(dir, { recursive: true });
  if (fs.existsSync(file)) return (cached = fs.readFileSync(file, 'utf8').trim());
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(file, generated, { mode: 0o600 });
  return (cached = generated);
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function newToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

// AES-256-GCM helpers used for stored API keys
function key(): Buffer {
  return crypto.scryptSync(getSecret(), 'vingrity-settings', 32);
}

export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), enc.toString('base64')].join('.');
}

export function decrypt(payload: string): string {
  const [iv, tag, enc] = payload.split('.').map(p => Buffer.from(p, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
}
