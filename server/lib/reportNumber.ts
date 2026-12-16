import { db } from '../db/index';

/** "Darshan Modi" -> "DM". One name -> first two letters. */
export function initialsOf(name: string): string {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  const raw = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] || '').slice(0, 2);
  return raw.toUpperCase().replace(/[^A-Z]/g, '') || 'XX';
}

/** Report number: MMDDYY + technician initials + "-" + method + two-digit sequence, e.g. 103026DM-MT01. */
export async function nextReportNumber(technicianName: string, type: string, dateIso?: string, t: { all: typeof db.all } = db): Promise<string> {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateIso || '');
  const d = m ? { y: m[1], mo: m[2], da: m[3] } : (() => { const n = new Date(); return { y: String(n.getFullYear()), mo: String(n.getMonth() + 1).padStart(2, '0'), da: String(n.getDate()).padStart(2, '0') }; })();
  const prefix = `${d.mo}${d.da}${d.y.slice(2)}${initialsOf(technicianName)}-${type}`;
  const rows = await t.all<{ report_number: string }>('SELECT report_number FROM reports WHERE report_number LIKE ?', [`${prefix}%`]);
  let max = 0;
  const re = new RegExp(`^${prefix}(\\d+)$`);
  for (const r of rows) { const mm = re.exec(r.report_number); if (mm) max = Math.max(max, parseInt(mm[1], 10)); }
  return `${prefix}${String(max + 1).padStart(2, '0')}`;
}
