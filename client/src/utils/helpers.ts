import { type ClassValue, clsx } from 'clsx';
import type { ReportType } from '../types';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Date-only strings (2026-10-04) are shown as written; SQLite timestamps (no zone) are UTC. */
function parse(date: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d); }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(date)) return new Date(date.replace(' ', 'T') + 'Z');
  return new Date(date);
}

export function formatDate(date: string | undefined | null): string {
  if (!date) return '—';
  const d = parse(date);
  return isNaN(+d) ? '—' : d.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatDateTime(date: string | undefined | null): string {
  if (!date) return '—';
  const d = parse(date);
  return isNaN(+d) ? '—' : d.toLocaleString('en-CA', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function timeAgo(date: string): string {
  const s = (Date.now() - +parse(date)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)} d ago`;
  return formatDate(date);
}

const CHIP = {
  grey:  'bg-[#ecf0f8] text-[#3d4452] border-[#dbe2f0]',
  green: 'bg-[#e8f5ec] text-[#13663a] border-[#cbe8d5]',
  blue:  'bg-[#cee7ff] text-[#004fb4] border-[#b5d9ff]',
  red:   'bg-[#fdeceb] text-[#a7261b] border-[#f6cfcb]',
  amber: 'bg-[#fff4e0] text-[#85540a] border-[#f7e0b4]',
  ink:   'bg-[#1b1b1b] text-white border-[#1b1b1b]',
};
export { CHIP };

export function getStatusColor(status: string): string {
  const map: Record<string, string> = {
    draft: CHIP.grey, active: CHIP.blue, submitted: CHIP.amber, pending_review: CHIP.amber, approved: CHIP.green,
    rejected: CHIP.red, completed: CHIP.green, archived: CHIP.grey,
    pending: CHIP.amber, accepted: CHIP.green, declined: CHIP.red, assigned: CHIP.grey, expired: CHIP.red, revoked: CHIP.grey,
  };
  return map[status] || CHIP.grey;
}

export function getPriorityColor(priority: string): string {
  const map: Record<string, string> = { low: CHIP.grey, medium: CHIP.blue, high: CHIP.amber, critical: CHIP.red };
  return map[priority] || CHIP.grey;
}

export function getReportTypeColor(_type: string): string { return CHIP.grey; }

export function getReportTypeName(type: string): string {
  const map: Record<string, string> = {
    MT: 'Magnetic Particle', PT: 'Penetrant Testing', UT: 'Ultrasonic Testing', VT: 'Visual Testing', RT: 'Radiographic Testing', CI: 'Coating Inspection', TPI: 'Third Party Inspection',
  };
  return map[type] || type;
}

export function getStatusDot(status: string): string {
  const map: Record<string, string> = {
    draft: 'bg-slate-400', active: 'bg-[#0071fe]', submitted: 'bg-amber-500', pending_review: 'bg-amber-500', approved: 'bg-emerald-600',
    rejected: 'bg-red-600', completed: 'bg-emerald-600', archived: 'bg-slate-300',
  };
  return map[status] || 'bg-slate-400';
}

/** Calibration / certificate expiry presentation */
export function expiryChip(status?: string): { label: string; cls: string } {
  if (status === 'overdue') return { label: 'Expired', cls: CHIP.red };
  if (status === 'due_soon') return { label: 'Due soon', cls: CHIP.amber };
  if (status === 'valid') return { label: 'Current', cls: CHIP.green };
  return { label: 'No date', cls: CHIP.grey };
}

export function daysText(days: number | null | undefined): string {
  if (days === null || days === undefined) return '';
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} overdue`;
  if (days === 0) return 'Due today';
  return `${days} day${days === 1 ? '' : 's'} left`;
}

export const roleLabel = (r?: string) => ({ admin: 'Administrator', supervisor: 'Supervisor', technician: 'Technician', viewer: 'Client / Viewer' } as Record<string, string>)[r || ''] || r || '';

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const REPORT_TYPES: ReportType[] = ['MT', 'PT', 'UT', 'VT', 'RT', 'CI', 'TPI'];
export const EXAM_STANDARDS = ['ASME V Article 6', 'ASTM E 165', 'CSA W59', 'CSA W59, Sect 8.2', 'AWS D1.1', 'AWS D1.1, Sect 6, Part F', 'AWS D1.5'];
export const ACCEPTANCE_STANDARDS = ['ASME I', 'ASME VIII, Div 1, App 8', 'ASME VIII, Div 2, Sect 7.5.7.2', 'ASME B31.1', 'ASME B31.3', 'CSA W59', 'CSA W59, Sect 11', 'CSA W59, Sect 12'];
export const ROLES = ['admin', 'supervisor', 'technician', 'viewer'] as const;
export const CERT_LEVELS = ['Level I', 'Level II', 'Level III'];

/** Report status as people read it. */
export function statusLabel(status: string): string {
  const map: Record<string, string> = { draft: 'Draft', pending_review: 'Pending Approval', submitted: 'Pending Approval', approved: 'Approved', rejected: 'Rejected', active: 'Active', completed: 'Completed', archived: 'Archived', pending: 'Pending', accepted: 'Accepted', declined: 'Declined', assigned: 'Assigned', expired: 'Expired', revoked: 'Cancelled' };
  return map[status] || status.charAt(0).toUpperCase() + status.slice(1);
}

/** 125 -> "2h 05m" */
export function hoursText(minutes: number | null | undefined): string {
  const m = Math.max(0, Math.round(minutes || 0));
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}
/** 125 -> "2.08" (payroll decimal hours) */
export const decimalHours = (minutes: number | null | undefined) => ((minutes || 0) / 60).toFixed(2);
/** Clock time as people read it on a phone: 7:05 AM */
export function clockTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso); return isNaN(+d) ? '—' : d.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
}
/** Date input / datetime-local helpers (local time, not UTC) */
const p2 = (n: number) => String(n).padStart(2, '0');
export const toLocalDate = (d: Date = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const toLocalTime = (d: Date | string) => { const x = new Date(d); return `${p2(x.getHours())}:${p2(x.getMinutes())}`; };
/** "2026-12-07" + "07:30" -> ISO string in the device's time zone */
export const localToIso = (date: string, time: string) => new Date(`${date}T${time}:00`).toISOString();
