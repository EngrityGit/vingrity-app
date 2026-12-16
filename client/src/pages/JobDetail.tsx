import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Pencil } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { Modal, Badge, PageLoader, showToast, Avatar, Notice } from '../components/ui';
import { JobForm } from './Jobs';
import { ClockPanel } from '../components/Clock';
import { formatDate, getStatusColor, getPriorityColor, getReportTypeName, roleLabel, statusLabel } from '../utils/helpers';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const Row = ({ k, v }: { k: string; v?: React.ReactNode }) => (
  <div className="py-3 grid grid-cols-3 gap-4 text-[15px]" style={{ borderBottom: '1px solid #eef1f7' }}><dt className="text-[#6a7384]">{k}</dt><dd className="col-span-2">{v || '—'}</dd></div>
);

export default function JobDetail() {
  const { id } = useParams(); const nav = useNavigate();
  const { user } = useAuthStore();
  const [job, setJob] = useState<any>(null); const [edit, setEdit] = useState(false); const [err, setErr] = useState('');
  const manager = user?.role === 'admin' || user?.role === 'supervisor';
  const load = () => api.getJob(id!).then(setJob).catch(e => setErr(e.message));
  useEffect(() => { load(); }, [id]);

  if (err) return <Notice tone="error">{err}</Notice>;
  if (!job) return <PageLoader />;
  const mine = job.assignees.find((a: any) => a.userId === user?.id);

  const respond = async (status: string) => {
    try { await api.respondAssignment(job.id, user!.id, status); showToast(status === 'accepted' ? 'Job accepted' : status === 'declined' ? 'Job declined' : 'Marked as completed'); load(); }
    catch (e: any) { showToast(e.message, 'error'); }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <Link to="/jobs" className="inline-flex items-center gap-2 text-[14.5px] text-[#3d4452] hover:text-[#0071fe]"><ArrowLeft size={16} />All jobs</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[14px] text-[#6a7384]">{job.jobNumber}</p>
          <h1 className="page-title">{job.title}</h1>
          <div className="flex gap-2 mt-3"><Badge className={getStatusColor(job.status)}>{cap(job.status)}</Badge><Badge className={getPriorityColor(job.priority)}>{cap(job.priority)} priority</Badge></div>
        </div>
        <div className="flex gap-2">
          {manager && <button className="btn-secondary" onClick={() => setEdit(true)}><Pencil size={16} />Edit &amp; assign</button>}
          {user?.role !== 'viewer' && <button className="btn-primary" onClick={() => nav(`/reports/new?jobId=${job.id}`)}><Plus size={18} />New report</button>}
        </div>
      </div>

      {mine?.status === 'assigned' && (
        <Notice tone="info" title="This job was assigned to you">
          <div className="flex gap-3 mt-3"><button className="btn-primary btn-sm" onClick={() => respond('accepted')}>Accept job</button><button className="btn-secondary btn-sm" onClick={() => respond('declined')}>Decline</button></div>
        </Notice>
      )}
      {mine?.status === 'accepted' && job.status === 'active' && (
        <div className="flex items-center justify-between card !py-4"><span className="text-[15px]">You accepted this job.</span><button className="btn-secondary btn-sm" onClick={() => respond('completed')}>Mark my work complete</button></div>
      )}

      <div className="grid lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 space-y-6">
          <section className="card">
            <h2 className="section-title mb-2">Details</h2>
            <dl>
              <Row k="Client" v={manager ? <Link className="text-[#0071fe]" to={`/clients/${job.clientId}`}>{job.clientName}</Link> : job.clientName} />
              <Row k="Client contact" v={job.contactName ? `${job.contactName}${job.contactEmail ? ` · ${job.contactEmail}` : ''}` : ''} />
              <Row k="Work location" v={job.location} /><Row k="Project" v={job.project} /><Row k="PO / reference" v={job.poNumber} />
              <Row k="Methods" v={job.methods?.join(', ')} />
              <Row k="Schedule" v={job.startDate ? `${formatDate(job.startDate)}${job.endDate ? ' to ' + formatDate(job.endDate) : ''}` : ''} />
            </dl>
            {job.scopeOfWork && <><h3 className="text-[14px] text-[#6a7384] mt-5 mb-1.5">Scope of work</h3><p className="text-[15px] leading-relaxed whitespace-pre-wrap">{job.scopeOfWork}</p></>}
          </section>

          {mine?.status !== 'declined' && <ClockPanel job={{ id: job.id, jobNumber: job.jobNumber, title: job.title, clientName: job.clientName, status: job.status }} />}

          <section className="card !p-0 overflow-hidden">
            <div className="px-5 py-4" style={{ borderBottom: '1px solid var(--border)' }}><h2 className="section-title">Reports ({job.reports.length})</h2></div>
            {job.reports.length === 0 ? <p className="px-5 py-8 text-center text-[14.5px] text-[#6a7384]">No reports have been started for this job.</p> :
              <div className="divide-y divide-[#eef1f7]">{job.reports.map((r: any) => (
                <Link key={r.id} to={`/reports/${r.id}`} className="px-5 py-3.5 flex items-center justify-between hover:bg-[#f8faff]">
                  <span><span className="block text-[15px] font-medium">{r.reportNumber}</span><span className="block text-[13.5px] text-[#6a7384]">{getReportTypeName(r.type)} · {r.technicianName} · {formatDate(r.createdAt)}</span></span>
                  <Badge className={getStatusColor(r.status)}>{statusLabel(r.status)}</Badge></Link>))}</div>}
          </section>
        </div>

        <section className="lg:col-span-2 card self-start">
          <h2 className="section-title mb-3">Assigned technicians</h2>
          {job.assignees.length === 0 ? <p className="text-[14.5px] text-[#6a7384]">Nobody is assigned yet.</p> : (
            <ul className="divide-y divide-[#eef1f7]">{job.assignees.map((a: any) => (
              <li key={a.userId} className="py-3 flex items-center gap-3"><Avatar name={a.name} />
                <div className="flex-1 min-w-0"><div className="text-[15px] font-medium truncate">{a.name}</div><div className="text-[13px] text-[#6a7384]">{a.certLevel || roleLabel(a.role)}</div></div>
                <Badge className={getStatusColor(a.status)}>{cap(a.status)}</Badge></li>))}</ul>
          )}
        </section>
      </div>
      <Modal isOpen={edit} onClose={() => setEdit(false)} title="Edit job" size="lg"><JobForm job={job} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); load(); }} /></Modal>
    </div>
  );
}
