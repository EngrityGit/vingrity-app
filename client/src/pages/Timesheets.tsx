import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Clock, Download } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { Badge, EmptyState, PageLoader, SearchInput, SectionHeader, Select, StatCard, Notice } from '../components/ui';
import { decimalHours, formatDate, getStatusColor, hoursText, statusLabel, toLocalDate } from '../utils/helpers';

const mondayOf = (d: Date) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

export default function TimesheetsPage() {
  const { user } = useAuthStore(); const nav = useNavigate(); const [params] = useSearchParams();
  const manager = user?.role === 'admin' || user?.role === 'supervisor';
  const [rows, setRows] = useState<any[] | null>(null);
  const [q, setQ] = useState(''); const [status, setStatus] = useState(params.get('status') || ''); const [range, setRange] = useState('month');
  const jobId = params.get('jobId') || undefined;
  useEffect(() => { api.getTimesheets({ jobId }).then(setRows).catch(() => setRows([])); }, [jobId]);

  const list = useMemo(() => {
    const now = new Date(); const wk = mondayOf(now);
    const from = range === 'week' ? wk : range === 'lastweek' ? addDays(wk, -7) : range === 'month' ? new Date(now.getFullYear(), now.getMonth(), 1) : null;
    const to = range === 'lastweek' ? wk : null;
    return (rows || []).filter(r => (!status || r.status === status) && (!from || r.workDate >= toLocalDate(from)) && (!to || r.workDate < toLocalDate(to))
      && [r.sheetNumber, r.jobTitle, r.jobNumber, r.clientName, r.technicianName].some((v: string) => (v || '').toLowerCase().includes(q.toLowerCase())));
  }, [rows, q, status, range]);
  if (!rows) return <PageLoader />;

  const pending = rows.filter(r => r.status === 'pending_review').length;
  const toFinish = rows.filter(r => r.userId === user?.id && (r.status === 'draft' || r.status === 'rejected') && r.totals.totalMinutes > 0).length;
  const total = list.reduce((a, r) => a + r.totals.totalMinutes, 0);

  const exportCsv = () => {
    const head = ['Date', 'Timesheet', 'Technician', 'Job', 'Client', 'Regular h', 'Overtime h', 'Travel h', 'Standby h', 'Total h', 'Status'];
    const body = list.map(r => [r.workDate, r.sheetNumber, r.technicianName, r.jobNumber, r.clientName, decimalHours(r.totals.regularMinutes), decimalHours(r.totals.overtimeMinutes), decimalHours(r.totals.travelMinutes), decimalHours(r.totals.standbyMinutes), decimalHours(r.totals.totalMinutes), statusLabel(r.status)]);
    const csv = [head, ...body].map(l => l.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `timesheets-${toLocalDate()}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <div className="animate-fade-in">
      <SectionHeader title="Timesheets" description={manager ? 'Review and approve the time your team recorded on each job.' : 'Your time on each job. Start work from the job page.'}
        actions={<>{jobId && <Link to="/timesheets" className="btn-secondary">Show all jobs</Link>}{manager && <button className="btn-secondary" onClick={exportCsv} disabled={!list.length}><Download size={16} />Export CSV</button>}</>} />
      {toFinish > 0 && <div className="mb-5"><Notice tone="warn" title={`${toFinish} timesheet${toFinish > 1 ? 's' : ''} to finish`}>Open {toFinish > 1 ? 'them' : 'it'}, add your signature and submit for approval.</Notice></div>}
      {manager && <div className="grid grid-cols-2 gap-4 mb-6"><StatCard label="Waiting for approval" value={pending} to="/timesheets?status=pending_review" /><StatCard label="Hours in this list" value={decimalHours(total)} sub={hoursText(total)} /></div>}
      <div className="flex flex-wrap gap-3 mb-5">
        <div className="w-full sm:w-80"><SearchInput value={q} onChange={setQ} placeholder="Search timesheets" /></div>
        <div className="w-[calc(50%-6px)] sm:w-44"><Select value={range} onChange={e => setRange(e.target.value)} aria-label="Period"><option value="week">This week</option><option value="lastweek">Last week</option><option value="month">This month</option><option value="all">All time</option></Select></div>
        <div className="w-[calc(50%-6px)] sm:w-44"><Select value={status} onChange={e => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option>{['draft', 'pending_review', 'approved', 'rejected'].map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}</Select></div>
      </div>
      {list.length === 0 ? <div className="card"><EmptyState icon={<Clock size={30} strokeWidth={1.5} />} title="No timesheets found" description={rows.length ? 'Try a different period or filter.' : 'Open a job and press Start work. Your time will appear here.'} /></div> : (
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th>Timesheet</th><th>Job</th>{manager && <th className="hidden md:table-cell">Technician</th>}<th className="text-right">Hours</th><th>Status</th></tr></thead>
          <tbody>{list.map(r => (
            <tr key={r.id} className="clickable" onClick={() => nav(`/timesheets/${r.id}`)}>
              <td><div className="font-medium">{formatDate(r.workDate)}</div><div className="text-[13px] text-[#6a7384]">{r.sheetNumber}</div></td>
              <td><div>{r.jobTitle}</div><div className="text-[13px] text-[#6a7384]">{r.jobNumber} · {r.clientName}</div></td>
              {manager && <td className="hidden md:table-cell text-[#3d4452]">{r.technicianName}</td>}
              <td className="text-right tabular-nums"><div className="font-medium">{decimalHours(r.totals.totalMinutes)}</div>{r.running && <div className="text-[12.5px] text-[#13663a]">on the clock</div>}</td>
              <td><Badge className={getStatusColor(r.status)}>{statusLabel(r.status)}</Badge></td>
            </tr>))}</tbody></table></div>)}
    </div>
  );
}
