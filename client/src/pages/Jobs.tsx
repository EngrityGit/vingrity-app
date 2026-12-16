import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Briefcase, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { Modal, Input, Select, Textarea, SearchInput, EmptyState, Badge, PageLoader, SectionHeader, showToast, Avatar, Spinner } from '../components/ui';
import { formatDate, getStatusColor, getPriorityColor, CHIP, cn } from '../utils/helpers';

export const METHODS = ['MT', 'PT', 'UT', 'VT', 'RT', 'CI', 'TPI'];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const BLANK = { title: '', clientId: '', location: '', project: '', poNumber: '', scopeOfWork: '', status: 'active', priority: 'medium', startDate: '', endDate: '', methods: [] as string[], assignedUserIds: [] as string[] };

export function JobForm({ job, defaultClientId, onSaved, onClose }: { job?: any; defaultClientId?: string; onSaved: () => void; onClose: () => void }) {
  const [clients, setClients] = useState<any[]>([]);
  const [team, setTeam] = useState<any[]>([]);
  const [form, setForm] = useState<any>(job ? { ...BLANK, ...job, startDate: job.startDate || '', endDate: job.endDate || '', assignedUserIds: job.assignedUserIds || [], methods: job.methods || [] } : { ...BLANK, clientId: defaultClientId || '' });
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<any>) => setForm((f: any) => ({ ...f, [k]: e.target.value }));
  const toggle = (k: 'methods' | 'assignedUserIds', v: string) => setForm((f: any) => ({ ...f, [k]: f[k].includes(v) ? f[k].filter((x: string) => x !== v) : [...f[k], v] }));

  useEffect(() => { api.getClients().then(c => setClients(c.filter(x => x.isActive))); api.getDirectory().then(u => setTeam(u.filter(x => x.role !== 'viewer'))); }, []);

  const enhance = async () => {
    setAi(true);
    try { const r = await api.aiEnhance({ text: form.scopeOfWork, kind: 'job', context: { methods: form.methods.join(', '), location: form.location } }); setForm((f: any) => ({ ...f, scopeOfWork: r.text })); }
    catch (e: any) { showToast(e.message, 'error'); }
    setAi(false);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { job ? await api.updateJob(job.id, form) : await api.createJob(form); showToast(job ? 'Job updated' : 'Job created'); onSaved(); }
    catch (err: any) { showToast(err.message, 'error'); }
    setBusy(false);
  };

  return (
    <form onSubmit={save} className="p-6 space-y-5">
      <Input label="Job title" value={form.title} onChange={set('title')} required autoFocus />
      <div className="grid sm:grid-cols-2 gap-4">
        <Select label="Client" value={form.clientId} onChange={set('clientId')} required>
          <option value="">Select a client</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Input label="Client PO / reference" value={form.poNumber || ''} onChange={set('poNumber')} />
        <Input label="Work location" value={form.location || ''} onChange={set('location')} />
        <Input label="Project" value={form.project || ''} onChange={set('project')} />
        <Input label="Start date" type="date" value={form.startDate} onChange={set('startDate')} />
        <Input label="End date" type="date" value={form.endDate} onChange={set('endDate')} />
        <Select label="Priority" value={form.priority} onChange={set('priority')}>{['low', 'medium', 'high', 'critical'].map(p => <option key={p} value={p}>{cap(p)}</option>)}</Select>
        <Select label="Status" value={form.status} onChange={set('status')}>{['draft', 'active', 'completed', 'archived'].map(p => <option key={p} value={p}>{cap(p)}</option>)}</Select>
      </div>
      <div>
        <span className="label">Inspection methods</span>
        <div className="flex flex-wrap gap-2">
          {METHODS.map(m => (
            <button type="button" key={m} onClick={() => toggle('methods', m)} aria-pressed={form.methods.includes(m)}
              className={cn('px-4 min-h-[40px] rounded-lg border text-[14.5px]', form.methods.includes(m) ? 'bg-[#cee7ff] border-[#0071fe] text-[#004fb4] font-medium' : 'bg-white border-[#c9d1e0] text-[#3d4452]')}>{m}</button>
          ))}
        </div>
      </div>
      <div>
        <Textarea label="Scope of work" value={form.scopeOfWork || ''} onChange={set('scopeOfWork')} placeholder="What the technicians need to do on site" />
        <button type="button" onClick={enhance} disabled={ai || (form.scopeOfWork || '').trim().length < 3} className="btn-ghost btn-sm mt-1 -ml-2">
          {ai ? <Spinner size="sm" /> : <Sparkles size={15} />} Improve wording with AI
        </button>
      </div>
      <div>
        <span className="label">Assign to technicians</span>
        {team.length === 0 ? <p className="help">No team members yet. Invite people from the Team page.</p> : (
          <div className="rounded-lg border border-[#c9d1e0] divide-y divide-[#eef1f7] max-h-56 overflow-y-auto">
            {team.map(u => (
              <label key={u.id} className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-[#f8faff]">
                <input type="checkbox" className="w-[18px] h-[18px] accent-[#0071fe]" checked={form.assignedUserIds.includes(u.id)} onChange={() => toggle('assignedUserIds', u.id)} />
                <Avatar name={u.name} size={30} />
                <span className="flex-1 text-[15px]">{u.name}<span className="block text-[13px] text-[#6a7384]">{[u.certLevel, u.employmentType === 'contractor' ? 'Contractor' : null, u.companyName].filter(Boolean).join(' · ') || cap(u.role)}</span></span>
              </label>
            ))}
          </div>
        )}
        <p className="help">Selected people are notified by email and in the app.</p>
      </div>
      <div className="flex justify-end gap-3 pt-2">
        <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : job ? 'Save changes' : 'Create job'}</button>
      </div>
    </form>
  );
}

export default function JobsPage() {
  const { user } = useAuthStore();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [jobs, setJobs] = useState<any[] | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(params.get('status') || 'open');
  const [show, setShow] = useState(false);
  const manager = user?.role === 'admin' || user?.role === 'supervisor';
  const load = () => api.getJobs().then(setJobs).catch(e => showToast(e.message, 'error'));
  useEffect(() => { load(); }, []);

  const list = useMemo(() => (jobs || []).filter(j => {
    const s = q.toLowerCase();
    const okQ = !s || [j.title, j.jobNumber, j.clientName, j.location].some((v: string) => (v || '').toLowerCase().includes(s));
    const okS = status === 'all' ? j.status !== 'archived' : status === 'open' ? ['active', 'draft'].includes(j.status) : j.status === status;
    return okQ && okS;
  }), [jobs, q, status]);

  if (!jobs) return <PageLoader />;
  return (
    <div className="animate-fade-in">
      <SectionHeader title="Jobs" description={manager ? 'Create jobs for your clients and assign them to technicians.' : 'Jobs assigned to you.'}
        actions={manager && <button className="btn-primary" onClick={() => setShow(true)}><Plus size={18} />New job</button>} />
      <div className="flex flex-wrap gap-3 mb-5">
        <div className="w-full sm:w-80"><SearchInput value={q} onChange={setQ} placeholder="Search jobs, clients, locations" /></div>
        <div className="w-full sm:w-52"><Select value={status} onChange={e => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="open">Open jobs</option><option value="completed">Completed</option><option value="all">All (not archived)</option><option value="archived">Archived</option>
        </Select></div>
      </div>

      {list.length === 0 ? (
        <div className="card"><EmptyState icon={<Briefcase size={30} strokeWidth={1.5} />} title="No jobs found" description={manager ? 'Create a job and assign it to a technician to get started.' : 'You have no jobs in this view.'}
          action={manager && <button className="btn-primary" onClick={() => setShow(true)}><Plus size={18} />New job</button>} /></div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Job</th><th>Client</th><th className="hidden md:table-cell">Location</th><th className="hidden lg:table-cell">Dates</th><th>Assigned to</th><th>Status</th></tr></thead>
            <tbody>
              {list.map(j => (
                <tr key={j.id} className="clickable" onClick={() => nav(`/jobs/${j.id}`)}>
                  <td><div className="font-medium">{j.title}</div><div className="text-[13px] text-[#6a7384]">{j.jobNumber}{j.methods?.length ? ` · ${j.methods.join(', ')}` : ''}</div></td>
                  <td>{j.clientName}</td>
                  <td className="hidden md:table-cell text-[#3d4452]">{j.location || '—'}</td>
                  <td className="hidden lg:table-cell text-[#3d4452] whitespace-nowrap">{j.startDate ? formatDate(j.startDate) : '—'}{j.endDate ? ` – ${formatDate(j.endDate)}` : ''}</td>
                  <td>{j.assignees?.length ? <div className="flex items-center -space-x-1.5">{j.assignees.slice(0, 3).map((a: any) => <span key={a.userId} title={`${a.name} (${a.status})`} className="ring-2 ring-white rounded-full"><Avatar name={a.name} size={30} /></span>)}{j.assignees.length > 3 && <span className="pl-3 text-[13px] text-[#6a7384]">+{j.assignees.length - 3}</span>}</div> : <span className="text-[13.5px] text-[#a7261b]">Unassigned</span>}</td>
                  <td><div className="flex gap-1.5 flex-wrap"><Badge className={getStatusColor(j.status)}>{cap(j.status)}</Badge>{['high', 'critical'].includes(j.priority) && <Badge className={getPriorityColor(j.priority)}>{cap(j.priority)}</Badge>}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal isOpen={show} onClose={() => setShow(false)} title="New job" size="lg"><JobForm onClose={() => setShow(false)} onSaved={() => { setShow(false); load(); }} /></Modal>
    </div>
  );
}
