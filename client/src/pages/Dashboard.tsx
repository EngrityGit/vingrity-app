import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { api } from '../lib/api';
import { allDrafts, LocalDraft } from '../lib/offline';
import { useAuthStore } from '../store/auth';
import { PageLoader, StatCard, Badge, Notice } from '../components/ui';
import { formatDate, getStatusColor, getReportTypeName, daysText, cn, CHIP, statusLabel } from '../utils/helpers';

function Panel({ title, action, children }: { title: string; action?: { label: string; to: string }; children: React.ReactNode }) {
  return (
    <section className="card !p-0 overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid var(--border)' }}>
        <h2 className="section-title">{title}</h2>
        {action && <Link to={action.to} className="text-[14px] text-[#0071fe] font-medium inline-flex items-center gap-1">{action.label}<ArrowRight size={14} /></Link>}
      </div>
      {children}
    </section>
  );
}
const Empty = ({ text }: { text: string }) => <p className="px-5 py-8 text-center text-[14.5px] text-[#6a7384]">{text}</p>;

function Continue() {
  const { user } = useAuthStore();
  const [items, setItems] = useState<any[]>([]);
  const [local, setLocal] = useState<LocalDraft[]>([]);
  useEffect(() => {
    api.getReports().then(rs => setItems(rs.filter((r: any) => ['rejected', 'draft'].includes(r.status) && r.createdBy === user?.id).sort((a: any, b: any) => (a.status === 'rejected' ? -1 : 1) - (b.status === 'rejected' ? -1 : 1)).slice(0, 4))).catch(() => {});
    allDrafts(user?.id).then(d => setLocal(d.filter(x => !x.serverId).slice(0, 3)));
  }, [user?.id]);
  if (!items.length && !local.length) return null;
  return (
    <Panel title="Continue where you left off">
      <div className="divide-y divide-[#eef1f7]">
        {local.map(d => (
          <Link key={d.localId} to={`/reports/new?local=${d.localId}`} className="px-5 py-4 hover:bg-[#f8faff] flex items-center justify-between gap-4">
            <span><span className="block text-[15px] font-medium">{getReportTypeName(d.type)}{d.jobNumber ? ` · ${d.jobNumber}` : ''}</span><span className="block text-[13.5px] text-[#6a7384]">Saved on this device</span></span>
            <Badge className={CHIP.amber}>Not synced yet</Badge>
          </Link>))}
        {items.map(r => (
          <Link key={r.id} to={`/reports/new?edit=${r.id}&type=${r.type}`} className="px-5 py-4 hover:bg-[#f8faff] flex items-center justify-between gap-4">
            <span><span className="block text-[15px] font-medium">{r.reportNumber}</span><span className="block text-[13.5px] text-[#6a7384]">{getReportTypeName(r.type)} · {r.jobTitle}</span></span>
            <Badge className={getStatusColor(r.status)}>{r.status === 'rejected' ? 'Changes requested' : 'Draft'}</Badge>
          </Link>))}
      </div>
    </Panel>
  );
}

export default function Dashboard() {
  const { user } = useAuthStore();
  const nav = useNavigate();
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState('');
  useEffect(() => { api.getDashboard().then(setD).catch(e => setError(e.message)); }, []);

  if (error) return <Notice tone="error">{error}</Notice>;
  if (!d) return <PageLoader />;

  const manager = user?.role === 'admin' || user?.role === 'supervisor';
  const viewer = user?.role === 'viewer';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const attentionCount = d.attention.equipment.length + d.attention.credentials.length;

  return (
    <div className="space-y-8 animate-fade-in">
      <div>
        <h1 className="page-title">{greeting}, {user?.name?.split(' ')[0]}</h1>
        <p className="text-[15px] text-[#6a7384] mt-1">{new Date().toLocaleDateString('en-CA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
      </div>

      {user?.role === 'admin' && d.stats.pendingAccess > 0 && (
        <Notice tone="info" title={`${d.stats.pendingAccess} access request${d.stats.pendingAccess > 1 ? 's' : ''} waiting`}>
          <Link to="/team" className="underline font-medium">Review requests</Link>
        </Notice>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {!viewer && <StatCard label={manager ? 'Active jobs' : 'My active jobs'} value={d.stats.activeJobs} to="/jobs" />}
        {!viewer && <StatCard label="Draft reports" value={d.stats.draftReports} to="/reports?status=draft" />}
        <StatCard label={manager ? 'Pending approval' : 'Pending approval'} value={d.stats.awaitingReview} to="/reports?status=pending_review" />
        <StatCard label="Approved reports" value={d.stats.approvedReports} to="/reports?status=approved" />
      </div>

      <div className="grid lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 space-y-6">
          {!viewer && <Continue />}
          {!viewer && (
            <Panel title={manager ? 'Active jobs' : 'My jobs'} action={{ label: 'All jobs', to: '/jobs' }}>
              {d.myJobs.length === 0 ? <Empty text={manager ? 'No active jobs yet.' : 'No jobs are assigned to you right now.'} /> : (
                <div className="divide-y divide-[#eef1f7]">
                  {d.myJobs.map((j: any) => (
                    <button key={j.id} onClick={() => nav(`/jobs/${j.id}`)} className="w-full text-left px-5 py-4 hover:bg-[#f8faff] flex items-center justify-between gap-4">
                      <span className="min-w-0">
                        <span className="block text-[15px] font-medium truncate">{j.title}</span>
                        <span className="block text-[13.5px] text-[#6a7384] truncate">{j.jobNumber} · {j.clientName}{j.location ? ` · ${j.location}` : ''}</span>
                      </span>
                      <span className="flex items-center gap-3 flex-shrink-0">
                        {j.myStatus === 'assigned' && <Badge className={CHIP.amber}>Awaiting your reply</Badge>}
                        <span className="hidden sm:block text-[13.5px] text-[#6a7384]">{j.startDate ? formatDate(j.startDate) : ''}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </Panel>
          )}

          {manager && (
            <Panel title="Reports awaiting review" action={{ label: 'All reports', to: '/reports' }}>
              {d.awaitingReview.length === 0 ? <Empty text="Nothing is waiting for review." /> : (
                <div className="divide-y divide-[#eef1f7]">
                  {d.awaitingReview.map((r: any) => (
                    <Link key={r.id} to={`/reports/${r.id}`} className="px-5 py-4 hover:bg-[#f8faff] flex items-center justify-between gap-4">
                      <span><span className="block text-[15px] font-medium">{r.reportNumber}</span>
                        <span className="block text-[13.5px] text-[#6a7384]">{getReportTypeName(r.type)} · {r.technicianName} · {r.jobNumber}</span></span>
                      <span className="text-[13.5px] text-[#6a7384]">{formatDate(r.submittedAt)}</span>
                    </Link>
                  ))}
                </div>
              )}
            </Panel>
          )}

          {(viewer || !manager) && (
            <Panel title="Recent reports" action={{ label: 'All reports', to: '/reports' }}>
              {d.recentReports.length === 0 ? <Empty text="No reports yet." /> : (
                <div className="divide-y divide-[#eef1f7]">
                  {d.recentReports.map((r: any) => (
                    <Link key={r.id} to={`/reports/${r.id}`} className="px-5 py-4 hover:bg-[#f8faff] flex items-center justify-between gap-4">
                      <span><span className="block text-[15px] font-medium">{r.reportNumber}</span><span className="block text-[13.5px] text-[#6a7384]">{r.jobTitle}</span></span>
                      <Badge className={getStatusColor(r.status)}>{statusLabel(r.status)}</Badge>
                    </Link>
                  ))}
                </div>
              )}
            </Panel>
          )}
        </div>

        <div className="lg:col-span-2 space-y-6">
          {!viewer && (
            <Panel title="Needs attention">
              {attentionCount === 0 ? <Empty text="All calibrations and tickets are current." /> : (
                <div className="divide-y divide-[#eef1f7]">
                  {d.attention.equipment.map((e: any) => <AttentionRow key={`e${e.id}`} to="/equipment" title={e.name} sub={`Calibration${manager && e.holder ? ` · ${e.holder}` : ''}`} due={e.due} />)}
                  {d.attention.credentials.map((c: any) => <AttentionRow key={`c${c.id}`} to="/certifications" title={c.name} sub={`Ticket${manager && c.holder ? ` · ${c.holder}` : ''}`} due={c.due} />)}
                </div>
              )}
            </Panel>
          )}
          {manager && (
            <div className="grid grid-cols-2 gap-4">
              <StatCard label="Clients" value={d.stats.clients} to="/clients" />
              <StatCard label="Team members" value={d.stats.team} to={user?.role === 'admin' ? '/team' : undefined} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AttentionRow({ to, title, sub, due }: { to: string; title: string; sub: string; due: string }) {
  const days = Math.ceil((new Date(due + 'T23:59:59').getTime() - Date.now()) / 864e5);
  return (
    <Link to={to} className="px-5 py-3.5 hover:bg-[#f8faff] flex items-center justify-between gap-3">
      <span className="min-w-0"><span className="block text-[15px] font-medium truncate">{title}</span><span className="block text-[13.5px] text-[#6a7384] truncate">{sub}</span></span>
      <span className="text-right flex-shrink-0">
        <span className={cn('block text-[13.5px] font-medium', days < 0 ? 'text-[#a7261b]' : 'text-[#85540a]')}>{daysText(days)}</span>
        <span className="block text-[12.5px] text-[#6a7384]">{formatDate(due)}</span>
      </span>
    </Link>
  );
}
