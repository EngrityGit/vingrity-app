import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Building2 } from 'lucide-react';
import { api } from '../lib/api';
import { Modal, Input, Textarea, SearchInput, EmptyState, Badge, PageLoader, SectionHeader, showToast } from '../components/ui';
import { CHIP } from '../utils/helpers';

export const BLANK_CLIENT = { name: '', clientCode: '', industry: '', website: '', contactName: '', contactEmail: '', contactPhone: '', billingEmail: '', paymentTerms: '', address: '', city: '', province: '', postalCode: '', notes: '', isActive: true };

export function ClientForm({ client, onSaved, onClose }: { client?: any; onSaved: (c: any) => void; onClose: () => void }) {
  const [f, setF] = useState<any>(client ? { ...BLANK_CLIENT, ...Object.fromEntries(Object.entries(client).map(([k, v]) => [k, v ?? ''])) } : BLANK_CLIENT);
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<any>) => setF((x: any) => ({ ...x, [k]: e.target.value }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { const c = client ? await api.updateClient(client.id, f) : await api.createClient(f); showToast(client ? 'Client updated' : 'Client added'); onSaved(c); }
    catch (err: any) { showToast(err.message, 'error'); }
    setBusy(false);
  };
  return (
    <form onSubmit={save} className="p-6 space-y-5">
      <div className="grid sm:grid-cols-2 gap-4">
        <Input className="sm:col-span-2" label="Company name" value={f.name} onChange={set('name')} required autoFocus />
        <Input label="Industry" value={f.industry} onChange={set('industry')} placeholder="e.g. Rail, Oil and gas, Fabrication" />
        <Input label="Client code" value={f.clientCode} onChange={set('clientCode')} />
        <Input label="Main contact" value={f.contactName} onChange={set('contactName')} />
        <Input label="Contact email" type="email" value={f.contactEmail} onChange={set('contactEmail')} />
        <Input label="Contact phone" value={f.contactPhone} onChange={set('contactPhone')} />
        <Input label="Website" value={f.website} onChange={set('website')} />
        <Input label="Billing email" type="email" value={f.billingEmail} onChange={set('billingEmail')} />
        <Input label="Payment terms" value={f.paymentTerms} onChange={set('paymentTerms')} placeholder="e.g. Net 30" />
        <Input className="sm:col-span-2" label="Street address" value={f.address} onChange={set('address')} />
        <Input label="City" value={f.city} onChange={set('city')} />
        <div className="grid grid-cols-2 gap-4"><Input label="Province" value={f.province} onChange={set('province')} /><Input label="Postal code" value={f.postalCode} onChange={set('postalCode')} /></div>
      </div>
      <Textarea label="Notes" value={f.notes} onChange={set('notes')} placeholder="Site access rules, safety orientation requirements, report preferences" />
      {client && <label className="flex items-center gap-3 text-[15px]"><input type="checkbox" className="w-[18px] h-[18px] accent-[#0071fe]" checked={f.isActive} onChange={e => setF((x: any) => ({ ...x, isActive: e.target.checked }))} />Active client</label>}
      <div className="flex justify-end gap-3"><button type="button" className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save client'}</button></div>
    </form>
  );
}

export function ClientsPage() {
  const nav = useNavigate();
  const [clients, setClients] = useState<any[] | null>(null);
  const [q, setQ] = useState(''); const [show, setShow] = useState(false); const [archived, setArchived] = useState(false);
  const load = () => api.getClients().then(setClients).catch(e => showToast(e.message, 'error'));
  useEffect(() => { load(); }, []);
  if (!clients) return <PageLoader />;
  const list = clients.filter(c => (archived ? !c.isActive : c.isActive) && [c.name, c.contactName, c.city, c.industry].some((v: string) => (v || '').toLowerCase().includes(q.toLowerCase())));

  return (
    <div className="animate-fade-in">
      <SectionHeader title="Clients" description="Every company you do inspection work for, with their contacts and job history."
        actions={<button className="btn-primary" onClick={() => setShow(true)}><Plus size={18} />Add client</button>} />
      <div className="flex flex-wrap gap-3 mb-5 items-center">
        <div className="w-full sm:w-80"><SearchInput value={q} onChange={setQ} placeholder="Search clients" /></div>
        <label className="flex items-center gap-2 text-[14.5px] text-[#3d4452]"><input type="checkbox" className="w-[18px] h-[18px] accent-[#0071fe]" checked={archived} onChange={e => setArchived(e.target.checked)} />Show archived</label>
      </div>
      {list.length === 0 ? <div className="card"><EmptyState icon={<Building2 size={30} strokeWidth={1.5} />} title="No clients found" description="Add your first client to start creating jobs." action={<button className="btn-primary" onClick={() => setShow(true)}><Plus size={18} />Add client</button>} /></div> : (
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th>Client</th><th className="hidden md:table-cell">Main contact</th><th className="hidden lg:table-cell">Location</th><th>Open jobs</th><th className="hidden sm:table-cell">Total jobs</th></tr></thead>
          <tbody>{list.map(c => (
            <tr key={c.id} className="clickable" onClick={() => nav(`/clients/${c.id}`)}>
              <td><div className="font-medium">{c.name}</div><div className="text-[13px] text-[#6a7384]">{c.industry || '—'}</div></td>
              <td className="hidden md:table-cell"><div>{c.contactName || '—'}</div><div className="text-[13px] text-[#6a7384]">{c.contactEmail}</div></td>
              <td className="hidden lg:table-cell text-[#3d4452]">{[c.city, c.province].filter(Boolean).join(', ') || '—'}</td>
              <td>{c.activeJobCount > 0 ? <Badge className={CHIP.blue}>{c.activeJobCount}</Badge> : <span className="text-[#6a7384]">0</span>}</td>
              <td className="hidden sm:table-cell text-[#3d4452]">{c.jobCount}</td>
            </tr>))}</tbody></table></div>
      )}
      <Modal isOpen={show} onClose={() => setShow(false)} title="Add client" size="lg"><ClientForm onClose={() => setShow(false)} onSaved={c => { setShow(false); nav(`/clients/${c.id}`); }} /></Modal>
    </div>
  );
}
