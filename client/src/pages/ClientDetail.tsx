import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Pencil, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { Modal, Input, Badge, PageLoader, showToast, ConfirmDialog, Notice } from '../components/ui';
import { ClientForm } from './Clients';
import { JobForm } from './Jobs';
import { formatDate, getStatusColor } from '../utils/helpers';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function ClientDetail() {
  const { id } = useParams(); const nav = useNavigate(); const { user } = useAuthStore();
  const [c, setC] = useState<any>(null); const [err, setErr] = useState('');
  const [edit, setEdit] = useState(false); const [job, setJob] = useState(false);
  const [contact, setContact] = useState<any | null>(null); const [rm, setRm] = useState<any | null>(null); const [archive, setArchive] = useState(false);
  const load = () => api.getClient(id!).then(setC).catch(e => setErr(e.message));
  useEffect(() => { load(); }, [id]);
  if (err) return <Notice tone="error">{err}</Notice>;
  if (!c) return <PageLoader />;

  const saveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    try { contact.id ? await api.updateContact(c.id, contact.id, contact) : await api.addContact(c.id, contact); setContact(null); showToast('Contact saved'); load(); }
    catch (er: any) { showToast(er.message, 'error'); }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <Link to="/clients" className="inline-flex items-center gap-2 text-[14.5px] text-[#3d4452] hover:text-[#0071fe]"><ArrowLeft size={16} />All clients</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="page-title">{c.name}</h1><p className="text-[15px] text-[#6a7384] mt-1">{[c.industry, [c.city, c.province].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
          {!c.isActive && <Badge className="mt-2 bg-[#ecf0f8] text-[#3d4452] border-[#dbe2f0]">Archived</Badge>}</div>
        <div className="flex gap-2"><button className="btn-secondary" onClick={() => setEdit(true)}><Pencil size={16} />Edit</button><button className="btn-primary" onClick={() => setJob(true)}><Plus size={18} />New job</button></div>
      </div>

      <div className="grid lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 space-y-6">
          <section className="card !p-0 overflow-hidden">
            <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border)' }}><h2 className="section-title">Jobs ({c.jobs.length})</h2></div>
            {c.jobs.length === 0 ? <p className="px-5 py-8 text-center text-[14.5px] text-[#6a7384]">No jobs for this client yet.</p> :
              <div className="divide-y divide-[#eef1f7]">{c.jobs.map((j: any) => (
                <button key={j.id} onClick={() => nav(`/jobs/${j.id}`)} className="w-full text-left px-5 py-3.5 hover:bg-[#f8faff] flex items-center justify-between gap-4">
                  <span><span className="block text-[15px] font-medium">{j.title}</span><span className="block text-[13.5px] text-[#6a7384]">{j.jobNumber}{j.location ? ` · ${j.location}` : ''}{j.startDate ? ` · ${formatDate(j.startDate)}` : ''} · {j.reportsCount} report{j.reportsCount === 1 ? '' : 's'}</span></span>
                  <Badge className={getStatusColor(j.status)}>{cap(j.status)}</Badge></button>))}</div>}
          </section>
        </div>
        <div className="lg:col-span-2 space-y-6">
          <section className="card">
            <div className="flex items-center justify-between mb-2"><h2 className="section-title">Contacts</h2><button className="btn-ghost btn-sm" onClick={() => setContact({ name: '', title: '', email: '', phone: '', isPrimary: c.contacts.length === 0 })}><Plus size={15} />Add</button></div>
            {c.contactName && <div className="py-3" style={{ borderBottom: '1px solid #eef1f7' }}><div className="text-[15px] font-medium">{c.contactName}</div><div className="text-[13.5px] text-[#6a7384]">{[c.contactEmail, c.contactPhone].filter(Boolean).join(' · ')}</div></div>}
            {c.contacts.map((k: any) => (
              <div key={k.id} className="py-3 flex items-start justify-between gap-2" style={{ borderBottom: '1px solid #eef1f7' }}>
                <div><div className="text-[15px] font-medium">{k.name} {k.isPrimary && <span className="ml-1 text-[12px] text-[#004fb4] bg-[#cee7ff] px-2 py-0.5 rounded-full">Primary</span>}</div>
                  <div className="text-[13.5px] text-[#6a7384]">{[k.title, k.email, k.phone].filter(Boolean).join(' · ')}</div></div>
                <div className="flex"><button className="p-2 text-[#6a7384] hover:text-[#0071fe]" aria-label="Edit contact" onClick={() => setContact(k)}><Pencil size={15} /></button>
                  <button className="p-2 text-[#6a7384] hover:text-[#a7261b]" aria-label="Remove contact" onClick={() => setRm(k)}><Trash2 size={15} /></button></div>
              </div>))}
            {!c.contactName && c.contacts.length === 0 && <p className="text-[14.5px] text-[#6a7384] py-3">No contacts yet.</p>}
          </section>
          <section className="card">
            <h2 className="section-title mb-2">Company details</h2>
            {[['Address', [c.address, c.city, c.province, c.postalCode].filter(Boolean).join(', ')], ['Website', c.website], ['Billing email', c.billingEmail], ['Payment terms', c.paymentTerms], ['Client code', c.clientCode]].map(([k, v]) => (
              <div key={k} className="py-2.5 text-[14.5px] grid grid-cols-3 gap-3" style={{ borderBottom: '1px solid #eef1f7' }}><span className="text-[#6a7384]">{k}</span><span className="col-span-2 break-words">{v || '—'}</span></div>))}
            {c.notes && <><h3 className="text-[14px] text-[#6a7384] mt-4 mb-1">Notes</h3><p className="text-[14.5px] whitespace-pre-wrap">{c.notes}</p></>}
            {user?.role === 'admin' && c.isActive && <button className="btn-danger btn-sm mt-5" onClick={() => setArchive(true)}>Archive client</button>}
          </section>
        </div>
      </div>

      <Modal isOpen={edit} onClose={() => setEdit(false)} title="Edit client" size="lg"><ClientForm client={c} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); load(); }} /></Modal>
      <Modal isOpen={job} onClose={() => setJob(false)} title={`New job for ${c.name}`} size="lg"><JobForm defaultClientId={c.id} onClose={() => setJob(false)} onSaved={() => { setJob(false); load(); }} /></Modal>
      <Modal isOpen={!!contact} onClose={() => setContact(null)} title={contact?.id ? 'Edit contact' : 'Add contact'}>
        {contact && <form onSubmit={saveContact} className="p-6 space-y-4">
          <Input label="Name" value={contact.name} onChange={e => setContact({ ...contact, name: e.target.value })} required autoFocus />
          <Input label="Job title" value={contact.title || ''} onChange={e => setContact({ ...contact, title: e.target.value })} />
          <Input label="Email" type="email" value={contact.email || ''} onChange={e => setContact({ ...contact, email: e.target.value })} />
          <Input label="Phone" value={contact.phone || ''} onChange={e => setContact({ ...contact, phone: e.target.value })} />
          <label className="flex items-center gap-3 text-[15px]"><input type="checkbox" className="w-[18px] h-[18px] accent-[#0071fe]" checked={!!contact.isPrimary} onChange={e => setContact({ ...contact, isPrimary: e.target.checked })} />Primary contact</label>
          <div className="flex justify-end gap-3"><button type="button" className="btn-secondary" onClick={() => setContact(null)}>Cancel</button><button className="btn-primary">Save contact</button></div>
        </form>}
      </Modal>
      <ConfirmDialog isOpen={!!rm} onClose={() => setRm(null)} danger title="Remove contact?" message={`${rm?.name} will be removed from this client.`} confirmLabel="Remove" onConfirm={async () => { await api.deleteContact(c.id, rm.id); load(); }} />
      <ConfirmDialog isOpen={archive} onClose={() => setArchive(false)} danger title="Archive this client?" message="The client and its jobs stay in your records but will no longer appear in lists by default." confirmLabel="Archive" onConfirm={async () => { await api.deleteClient(c.id); showToast('Client archived'); nav('/clients'); }} />
    </div>
  );
}
