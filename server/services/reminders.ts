import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index';
import { notify, adminIds } from '../lib/notify';
import { sendMail, APP_URL } from '../lib/mailer';

/** Days-before-due thresholds that trigger a reminder. 0 = due today. Overdue repeats weekly. */
const THRESHOLDS = [30, 14, 7, 3, 1, 0];

function bucketFor(days: number): string | null {
  if (days < 0) return `overdue-${Math.floor(Math.abs(days) / 7)}`;
  const t = THRESHOLDS.find(x => days <= x);
  return t === undefined ? null : `d${t}`;
}

async function claim(kind: string, entityId: string, bucket: string): Promise<boolean> {
  const r = await db.run('INSERT INTO reminder_log (id, kind, entity_id, bucket) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', [uuidv4(), kind, entityId, bucket]);
  return r.rowCount > 0;
}

function phrase(days: number): string {
  if (days < 0) return `expired ${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} ago`;
  if (days === 0) return 'expires today';
  return `expires in ${days} day${days === 1 ? '' : 's'}`;
}

async function remind(userId: string, kind: 'equipment' | 'credential', entityId: string, label: string, due: string, days: number, link: string) {
  const bucket = bucketFor(days);
  if (!bucket || !(await claim(kind, entityId, bucket))) return 0;
  const verb = kind === 'equipment' ? 'calibration' : 'certificate';
  const title = days < 0 ? `${label}: ${verb} overdue` : `${label}: ${verb} due soon`;
  const body = `${label} ${verb} ${phrase(days)} (${due}).`;

  const user = await db.get<any>('SELECT email, name FROM users WHERE id = ? AND is_active = TRUE', [userId]);
  await notify(userId, `${kind}_reminder`, title, body, link);
  if (user) {
    await sendMail({
      to: user.email, subject: title, title,
      html: `<p>Hello ${user.name},</p><p>${body}</p><p>${kind === 'equipment' ? 'Please arrange calibration and upload the new certificate so your records stay current.' : 'Please renew it and upload the new copy so your records stay current.'}</p>`,
      cta: { label: kind === 'equipment' ? 'Update calibration' : 'Update my tickets', url: `${APP_URL}${link}` },
    });
  }
  // Administrators are told once it is within a week or overdue.
  if (days <= 7) for (const a of (await adminIds()).filter(a => a !== userId)) await notify(a, `${kind}_reminder`, title, `${body} Holder: ${user?.name || 'unassigned'}.`, link);
  return 1;
}

export async function runReminders(): Promise<{ sent: number }> {
  let sent = 0;
  const eq = await db.all<any>(`SELECT id, name, serial_number, cal_due_date, COALESCE(assigned_user_id, owner_user_id) AS holder
    FROM equipment WHERE status = 'in_service' AND cal_due_date IS NOT NULL AND cal_due_date <= CURRENT_DATE + 30`);
  for (const e of eq) {
    const days = Math.ceil((new Date(e.cal_due_date + 'T23:59:59').getTime() - Date.now()) / 864e5);
    const label = e.serial_number ? `${e.name} (S/N ${e.serial_number})` : e.name;
    if (e.holder) sent += await remind(e.holder, 'equipment', e.id, label, e.cal_due_date, days, '/equipment');
    else for (const a of await adminIds()) sent += await remind(a, 'equipment', e.id, label, e.cal_due_date, days, '/equipment');
  }
  const cr = await db.all<any>(`SELECT id, user_id, name, expires_on FROM credentials WHERE expires_on IS NOT NULL AND expires_on <= CURRENT_DATE + 30`);
  for (const c of cr) {
    const days = Math.ceil((new Date(c.expires_on + 'T23:59:59').getTime() - Date.now()) / 864e5);
    sent += await remind(c.user_id, 'credential', c.id, c.name, c.expires_on, days, '/certifications');
  }
  if (sent) console.log(`[reminders] ${sent} reminder(s) sent`);
  return { sent };
}

export function startReminderScheduler() {
  const run = () => runReminders().catch(e => console.error('[reminders]', e.message));
  setTimeout(run, 15_000);
  setInterval(run, 6 * 60 * 60 * 1000);
}
