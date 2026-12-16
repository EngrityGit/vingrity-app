import { db } from '../db/index';

export async function getSetting<T = any>(key: string, fallback: T): Promise<T> {
  const row = await db.get<{ value: T }>('SELECT value FROM settings WHERE key = ?', [key]);
  return row ? row.value : fallback;
}

export async function setSetting(key: string, value: unknown) {
  await db.run(`INSERT INTO settings (key, value, updated_at) VALUES (?, ?::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [key, JSON.stringify(value)]);
}

export const DEFAULT_COMPANY = {
  name: 'Vingrity NDT & Technical Inc.',
  address: '201-9403 63 Ave NW, Edmonton, AB  T6E 0G2',
  phone: '(780) 800-6297',
  email: 'info@vingrity.com',
  website: 'www.vingrity.com',
  tagline: '',
  certifications: 'CGSB / ISO 9712 certified personnel',
  disclaimer: 'This report is the property of the client named above. It may not be reproduced except in full without written approval from the issuer.',
};

export const getCompany = async () => ({ ...DEFAULT_COMPANY, ...(await getSetting('company', {})) });
export type SignupMode = 'invite_only' | 'request_access';
export const getSignupMode = () => getSetting<SignupMode>('signup_mode', 'request_access');
