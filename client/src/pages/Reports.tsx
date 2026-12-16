import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, FileText } from 'lucide-react';
import { api } from '../lib/api';
import { allDrafts, LocalDraft } from '../lib/offline';
import { useSyncStore } from '../store/sync';
import { CloudOff } from 'lucide-react';
import { useAuthStore } from '../store/auth';
import { Badge, PageLoader, EmptyState, SearchInput, SectionHeader, Select } from '../components/ui';
import { formatDate, getStatusColor, getReportTypeName, statusLabel } from '../utils/helpers';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function ReportsPage() {
  const { user } = useAuthStore(); const nav = useNavigate(); const [params] = useSearchParams();
  const [reports, setReports] = useState<any[] | null>(null);
  const [q, setQ] = useState(''); const [type, setType] = useState(''); const [status, setStatus] = useState(params.get('status') || '');
  const [drafts, setDrafts] = useState<LocalDraft[]>([]);
  const waiting = useSyncStore(st => st.waiting);
  useEffect(() => { api.getReports().then(setReports).catch(() => setReports([])); }, []);
  useEffect(() => { allDrafts(user?.id).then(d => setDrafts(d.filter(x => !x.serverId || x.dirty || x.error))); }, [waiting, user?.id]);
  if (!reports) return <PageLoader />;

  const list = reports.filter(r => (!type || r.type === type) && (!status || r.status === status) &&
    [r.reportNumber, r.jobTitle, r.clientName, r.technicianName, r.jobNumber].some((v: string) => (v || '').toLowerCase().includes(q.toLowerCase())));

  return (
    <div className="animate-fade-in">
      <SectionHeader title="Reports" description={user?.role === 'viewer' ? 'Approved inspection reports.' : 'Write, review and approve inspection reports.'}
        actions={user?.role !== 'viewer' && <Link to="/reports/new" className="btn-primary"><Plus size={18} />New report</Link>} />
      {drafts.length > 0 && (
        <div className="card !p-0 overflow-hidden mb-6">
          <div className="px-5 py-3.5 flex items-center gap-2" style={{ borderBottom: '1px solid var(--border)' }}><CloudOff size={16} className="text-[#85540a]" /><h2 className="section-title">On this device ({drafts.length})</h2></div>
          <div className="divide-y divide-[#eef1f7]">{drafts.map(d => (
            <Link key={d.localId} to={d.serverId ? `/reports/new?edit=${d.serverId}&type=${d.type}` : `/reports/new?local=${d.localId}`} className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#f8faff]">
              <span><span className="block text-[15px] font-medium">{getReportTypeName(d.type)}{d.jobNumber ? ` · ${d.jobNumber}` : ''}{d.data?.client ? ` · ${d.data.client}` : ''}</span>
                <span className="block text-[13.5px] text-[#6a7384]">Last changed {new Date(d.updatedAt).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></span>
              <Badge className={d.error ? 'bg-[#fdeceb] text-[#a7261b] border-[#f6cfcb]' : 'bg-[#fff4e0] text-[#85540a] border-[#f7e0b4]'}>{d.error ? 'Needs attention' : d.serverId ? 'Changes waiting to sync' : 'Not synced yet'}</Badge>
            </Link>))}</div>
        </div>)}
      <div className="flex flex-wrap gap-3 mb-5">
        <div className="w-full sm:w-80"><SearchInput value={q} onChange={setQ} placeholder="Search reports" /></div>
        <div className="w-[calc(50%-6px)] sm:w-48"><Select value={type} onChange={e => setType(e.target.value)} aria-label="Method"><option value="">All methods</option>{['MT', 'PT', 'UT', 'VT', 'RT', 'CI', 'TPI'].map(t => <option key={t} value={t}>{getReportTypeName(t)}</option>)}</Select></div>
        <div className="w-[calc(50%-6px)] sm:w-44"><Select value={status} onChange={e => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option>{['draft', 'pending_review', 'approved', 'rejected'].map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}</Select></div>
      </div>
      {list.length === 0 ? <div className="card"><EmptyState icon={<FileText size={30} strokeWidth={1.5} />} title="No reports found" description={reports.length ? 'Try a different search or filter.' : 'Reports you create will appear here.'} /></div> : (
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th>Report</th><th>Job</th><th className="hidden md:table-cell">Technician</th><th className="hidden sm:table-cell">Date</th><th>Status</th></tr></thead>
          <tbody>{list.map(r => (
            <tr key={r.id} className="clickable" onClick={() => nav(`/reports/${r.id}`)}>
              <td><div className="font-medium">{r.reportNumber}</div><div className="text-[13px] text-[#6a7384]">{getReportTypeName(r.type)}</div></td>
              <td><div>{r.jobTitle}</div><div className="text-[13px] text-[#6a7384]">{r.clientName}</div></td>
              <td className="hidden md:table-cell text-[#3d4452]">{r.technicianName}</td>
              <td className="hidden sm:table-cell text-[#3d4452] whitespace-nowrap">{formatDate(r.createdAt)}</td>
              <td><Badge className={getStatusColor(r.status)}>{statusLabel(r.status)}</Badge></td>
            </tr>))}</tbody></table></div>)}
    </div>
  );
}
