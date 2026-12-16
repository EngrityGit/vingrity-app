import React, { useEffect, useState } from 'react';
import { Plus, BadgeCheck, FileText } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { Modal, Input, Select, Textarea, EmptyState, Badge, PageLoader, SectionHeader, showToast, ConfirmDialog, Notice } from '../components/ui';
import { formatDate, expiryChip, daysText } from '../utils/helpers';

const TYPES: Record<string, string> = { safety_ticket: 'Safety ticket', ndt_cert: 'NDT certification', other: 'Other certificate' };
const SUGGEST = ['H2S Alive', 'Standard First Aid / CPR', 'CSTS / Basic Safety Orientation', 'Ground Disturbance Level 2', 'Fall Protection', 'WHMIS', 'TDG', 'Confined Space Entry', 'Rail Safety / Roadway Worker Protection', 'Radiation Safety'];

export default function CertificationsPage() {
  const { user } = useAuthStore();
  const manager = user?.role === 'admin' || user?.role === 'supervisor';
  const [rows, setRows] = useState<any[] | null>(null);
  const [team, setTeam] = useState<any[]>([]);
  const [who, setWho] = useState(''); // '' = everyone for managers
  const [form, setForm] = useState<any | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [del, setDel] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => api.getCredentials(manager ? who || undefined : undefined).then(setRows).catch(e => showToast(e.message, 'error'));
  useEffect(() => { load(); }, [who]);
  useEffect(() => { if (manager) api.getDirectory().then(setTeam); }, []);
  if (!rows) return <PageLoader />;

  const need = rows.filter(r => ['overdue', 'due_soon'].includes(r.expiry.status)).length;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { await api.saveCredential(form.id || null, { type: form.type, name: form.name, number: form.number, issuer: form.issuer, issuedOn: form.issuedOn, expiresOn: form.expiresOn, notes: form.notes, userId: form.userId }, file); showToast('Saved'); setForm(null); setFile(null); load(); }
    catch (err: any) { showToast(err.message, 'error'); }
    setBusy(false);
  };
  const set = (k: string) => (e: React.ChangeEvent<any>) => setForm((f: any) => ({ ...f, [k]: e.target.value }));
  const blank = { type: 'safety_ticket', name: '', number: '', issuer: '', issuedOn: '', expiresOn: '', notes: '', userId: manager ? (who || user!.id) : user!.id };

  return (
    <div className="animate-fade-in">
      <SectionHeader title="Safety tickets and certificates" description={manager ? 'Safety tickets and certifications for your team, with expiry reminders.' : 'Keep your safety tickets and certifications here. You will be reminded before they expire.'}
        actions={<button className="btn-primary" onClick={() => { setFile(null); setForm(blank); }}><Plus size={18} />Add ticket</button>} />
      {need > 0 && <div className="mb-5"><Notice tone="warn">{need} item{need > 1 ? 's are' : ' is'} expired or expiring within 30 days.</Notice></div>}
      {manager && <div className="w-full sm:w-72 mb-5"><Select value={who} onChange={e => { setRows(null); setWho(e.target.value); }} aria-label="Team member"><option value="">Everyone</option>{team.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></div>}

      {rows.length === 0 ? <div className="card"><EmptyState icon={<BadgeCheck size={30} strokeWidth={1.5} />} title="Nothing added yet" description="Add safety tickets such as H2S Alive, First Aid or Ground Disturbance, and upload a copy of each card." action={<button className="btn-primary" onClick={() => { setFile(null); setForm(blank); }}><Plus size={18} />Add ticket</button>} /></div> : (
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th>Ticket</th>{manager && <th>Holder</th>}<th className="hidden md:table-cell">Number</th><th>Expires</th><th>Status</th><th></th></tr></thead>
          <tbody>{rows.map(r => { const c = expiryChip(r.expiry.status); return (
            <tr key={r.id}>
              <td><div className="font-medium">{r.name}</div><div className="text-[13px] text-[#6a7384]">{TYPES[r.type]}{r.issuer ? ` · ${r.issuer}` : ''}</div></td>
              {manager && <td>{r.userName}</td>}
              <td className="hidden md:table-cell font-mono text-[13.5px]">{r.number || '—'}</td>
              <td>{r.expiresOn ? <><div>{formatDate(r.expiresOn)}</div><div className="text-[13px] text-[#6a7384]">{daysText(r.expiry.daysToDue)}</div></> : 'No expiry'}</td>
              <td><Badge className={c.cls}>{c.label}</Badge></td>
              <td className="text-right whitespace-nowrap">
                {r.fileId && <button className="btn-ghost btn-sm" onClick={() => api.openFile(r.fileId).catch((e: any) => showToast(e.message, 'error'))}><FileText size={15} />View</button>}
                <button className="btn-ghost btn-sm" onClick={() => { setFile(null); setForm({ ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? ''])) }); }}>Update</button>
              </td></tr>); })}</tbody></table></div>)}

      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?.id ? 'Update ticket' : 'Add ticket'}>
        {form && <form onSubmit={save} className="p-6 space-y-4">
          <Select label="Type" value={form.type} onChange={set('type')}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          <div><Input label="Name" value={form.name} onChange={set('name')} required list="cred-suggest" autoFocus /><datalist id="cred-suggest">{SUGGEST.map(s => <option key={s} value={s} />)}</datalist></div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Ticket / card number" value={form.number} onChange={set('number')} />
            <Input label="Issued by" value={form.issuer} onChange={set('issuer')} />
            <Input label="Issue date" type="date" value={form.issuedOn} onChange={set('issuedOn')} />
            <Input label="Expiry date" type="date" value={form.expiresOn} onChange={set('expiresOn')} />
          </div>
          {manager && !form.id && <Select label="For" value={form.userId} onChange={set('userId')}>{team.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>}
          <div><label className="label">Copy of the ticket (PDF or photo){form.fileId && ' — upload a new file to replace the current one'}</label>
            <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={e => setFile(e.target.files?.[0] || null)} className="block w-full text-[14.5px] file:mr-3 file:rounded-lg file:border file:border-[#c9d1e0] file:bg-white file:px-4 file:py-2 file:text-[14.5px] file:cursor-pointer" /></div>
          <div className="flex justify-between gap-3 pt-2">
            {form.id ? <button type="button" className="btn-danger btn-sm" onClick={() => { setDel(form); setForm(null); }}>Delete</button> : <span />}
            <div className="flex gap-3"><button type="button" className="btn-secondary" onClick={() => setForm(null)}>Cancel</button><button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
          </div>
        </form>}
      </Modal>
      <ConfirmDialog isOpen={!!del} onClose={() => setDel(null)} danger title="Delete this ticket?" message="The record and its uploaded copy will be removed." confirmLabel="Delete" onConfirm={async () => { await api.deleteCredential(del.id); load(); }} />
    </div>
  );
}
