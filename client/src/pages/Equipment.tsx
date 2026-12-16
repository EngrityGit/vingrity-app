import React, { useEffect, useState } from 'react';
import { Plus, Wrench, FileText } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { Modal, Input, Select, Textarea, SearchInput, EmptyState, Badge, PageLoader, SectionHeader, showToast, Tabs, ConfirmDialog, Notice } from '../components/ui';
import { formatDate, expiryChip, daysText } from '../utils/helpers';

const CATEGORIES = ['Flaw detector (UT)', 'UT probe / transducer', 'Yoke / magnetizing equipment', 'UV / black light', 'Light meter', 'Thickness gauge', 'Calibration block', 'Rail calibration block',  'Gauge / measuring tool', 'Other'];
const today = () => new Date().toISOString().slice(0, 10);

export default function EquipmentPage() {
  const { user } = useAuthStore();
  const manager = user?.role === 'admin' || user?.role === 'supervisor';
  const [scope, setScope] = useState<'mine' | 'all'>(manager ? 'all' : 'mine');
  const [items, setItems] = useState<any[] | null>(null);
  const [team, setTeam] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [form, setForm] = useState<any | null>(null);
  const [cal, setCal] = useState<any | null>(null);
  const [calFile, setCalFile] = useState<File | null>(null);
  const [history, setHistory] = useState<{ item: any; rows: any[] } | null>(null);
  const [retire, setRetire] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => api.getEquipment(scope).then(setItems).catch(e => showToast(e.message, 'error'));
  useEffect(() => { load(); }, [scope]);
  useEffect(() => { if (manager) api.getDirectory().then(setTeam); }, []);
  if (!items) return <PageLoader />;

  const list = items.filter(i => i.status !== 'retired' && [i.name, i.serialNumber, i.manufacturer, i.model, i.assignedName].some((v: string) => (v || '').toLowerCase().includes(q.toLowerCase())));
  const attention = list.filter(i => ['overdue', 'due_soon'].includes(i.cal.status)).length;

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { form.id ? await api.updateEquipment(form.id, form) : await api.createEquipment(form); showToast('Equipment saved'); setForm(null); load(); }
    catch (err: any) { showToast(err.message, 'error'); }
    setBusy(false);
  };
  const saveCal = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { await api.addCalibration(cal.id, { calibratedOn: cal.calibratedOn, dueOn: cal.dueOn, certificateNumber: cal.certificateNumber, performedBy: cal.performedBy, notes: cal.notes }, calFile); showToast('Calibration recorded'); setCal(null); setCalFile(null); load(); }
    catch (err: any) { showToast(err.message, 'error'); }
    setBusy(false);
  };
  const set = (k: string) => (e: React.ChangeEvent<any>) => setForm((f: any) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="animate-fade-in">
      <SectionHeader title="Equipment" description="Keep every instrument and its calibration certificate in one place. You will be reminded before a calibration expires."
        actions={<button className="btn-primary" onClick={() => setForm({ name: '', category: '', manufacturer: '', model: '', serialNumber: '', assetTag: '', calIntervalDays: 365, lastCalDate: '', calDueDate: '', notes: '', ownerUserId: manager ? '' : user!.id, assignedUserId: manager ? '' : user!.id })}><Plus size={18} />Add equipment</button>} />
      {manager && <div className="mb-5"><Tabs value={scope} onChange={s => { setItems(null); setScope(s); }} tabs={[{ id: 'all', label: 'All equipment' }, { id: 'mine', label: 'Assigned to me' }]} /></div>}
      {attention > 0 && <div className="mb-5"><Notice tone="warn">{attention} item{attention > 1 ? 's need' : ' needs'} calibration soon or {attention > 1 ? 'are' : 'is'} already overdue.</Notice></div>}
      <div className="w-full sm:w-80 mb-5"><SearchInput value={q} onChange={setQ} placeholder="Search name or serial number" /></div>

      {list.length === 0 ? <div className="card"><EmptyState icon={<Wrench size={30} strokeWidth={1.5} />} title="No equipment yet" description="Add the instruments you use for inspections and record their calibration." action={<button className="btn-primary" onClick={() => setForm({ name: '', calIntervalDays: 365, ownerUserId: manager ? '' : user!.id, assignedUserId: manager ? '' : user!.id })}><Plus size={18} />Add equipment</button>} /></div> : (
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th>Equipment</th><th className="hidden md:table-cell">Serial number</th><th className="hidden lg:table-cell">Held by</th><th>Calibration due</th><th>Status</th><th></th></tr></thead>
          <tbody>{list.map(i => { const c = expiryChip(i.cal.status); return (
            <tr key={i.id}>
              <td><div className="font-medium">{i.name}</div><div className="text-[13px] text-[#6a7384]">{[i.manufacturer, i.model, i.category].filter(Boolean).join(' · ')}</div></td>
              <td className="hidden md:table-cell font-mono text-[13.5px]">{i.serialNumber || '—'}</td>
              <td className="hidden lg:table-cell text-[#3d4452]">{i.assignedName || i.ownerName || 'Company'}{i.ownerUserId && i.ownerUserId !== i.assignedUserId ? '' : ''}</td>
              <td>{i.calDueDate ? <><div>{formatDate(i.calDueDate)}</div><div className="text-[13px] text-[#6a7384]">{daysText(i.cal.daysToDue)}</div></> : '—'}</td>
              <td><Badge className={c.cls}>{c.label}</Badge></td>
              <td className="text-right whitespace-nowrap">
                <button className="btn-secondary btn-sm" onClick={() => setCal({ id: i.id, name: i.name, calibratedOn: today(), dueOn: '', certificateNumber: '', performedBy: '', notes: '', interval: i.calIntervalDays })}>Record calibration</button>
                <button className="btn-ghost btn-sm" onClick={async () => setHistory({ item: i, rows: await api.getCalibrations(i.id) })}>History</button>
                <button className="btn-ghost btn-sm" onClick={() => setForm({ ...Object.fromEntries(Object.entries(i).map(([k, v]) => [k, v ?? ''])) })}>Edit</button>
              </td></tr>); })}</tbody></table></div>
      )}

      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?.id ? 'Edit equipment' : 'Add equipment'} size="lg">
        {form && <form onSubmit={save} className="p-6 space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <Input className="sm:col-span-2" label="Name" value={form.name} onChange={set('name')} placeholder="e.g. Olympus Epoch 600" required autoFocus />
            <Select label="Category" value={form.category || ''} onChange={set('category')}><option value="">Select</option>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</Select>
            <Input label="Serial number" value={form.serialNumber || ''} onChange={set('serialNumber')} />
            <Input label="Manufacturer" value={form.manufacturer || ''} onChange={set('manufacturer')} />
            <Input label="Model" value={form.model || ''} onChange={set('model')} />
            <Input label="Calibration interval (days)" type="number" min={1} value={form.calIntervalDays || ''} onChange={set('calIntervalDays')} hint="Used to work out the next due date." />
            {!form.id && <Input label="Last calibrated on" type="date" value={form.lastCalDate || ''} onChange={set('lastCalDate')} />}
            <Input label="Calibration due date" type="date" value={form.calDueDate || ''} onChange={set('calDueDate')} hint="Leave empty to calculate from the interval." />
            <Input label="Asset tag" value={form.assetTag || ''} onChange={set('assetTag')} />
            {manager && <>
              <Select label="Owner" value={form.ownerUserId || ''} onChange={set('ownerUserId')}><option value="">Company owned</option>{team.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
              <Select label="Currently held by" value={form.assignedUserId || ''} onChange={set('assignedUserId')}><option value="">Unassigned</option>{team.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
            </>}
          </div>
          <Textarea label="Notes" value={form.notes || ''} onChange={set('notes')} className="[&_textarea]:min-h-[72px]" />
          <div className="flex justify-between gap-3">
            {form.id ? <button type="button" className="btn-danger btn-sm" onClick={() => { setRetire(form); setForm(null); }}>Retire equipment</button> : <span />}
            <div className="flex gap-3"><button type="button" className="btn-secondary" onClick={() => setForm(null)}>Cancel</button><button className="btn-primary" disabled={busy}>Save</button></div>
          </div>
        </form>}
      </Modal>

      <Modal isOpen={!!cal} onClose={() => setCal(null)} title={`Record calibration — ${cal?.name || ''}`}>
        {cal && <form onSubmit={saveCal} className="p-6 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Calibration date" type="date" value={cal.calibratedOn} onChange={e => setCal({ ...cal, calibratedOn: e.target.value })} required />
            <Input label="Next due date" type="date" value={cal.dueOn} onChange={e => setCal({ ...cal, dueOn: e.target.value })} hint={cal.interval ? `Left empty, it is set ${cal.interval} days after calibration.` : 'Required if no interval is set.'} />
            <Input label="Certificate number" value={cal.certificateNumber} onChange={e => setCal({ ...cal, certificateNumber: e.target.value })} />
            <Input label="Calibrated by" value={cal.performedBy} onChange={e => setCal({ ...cal, performedBy: e.target.value })} />
          </div>
          <div><label className="label">Calibration certificate (PDF or image)</label>
            <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={e => setCalFile(e.target.files?.[0] || null)} className="block w-full text-[14.5px] file:mr-3 file:rounded-lg file:border file:border-[#c9d1e0] file:bg-white file:px-4 file:py-2 file:text-[14.5px] file:cursor-pointer" /></div>
          <Textarea label="Notes" value={cal.notes} onChange={e => setCal({ ...cal, notes: e.target.value })} className="[&_textarea]:min-h-[64px]" />
          <div className="flex justify-end gap-3"><button type="button" className="btn-secondary" onClick={() => setCal(null)}>Cancel</button><button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save calibration'}</button></div>
        </form>}
      </Modal>

      <Modal isOpen={!!history} onClose={() => setHistory(null)} title={`Calibration history — ${history?.item.name || ''}`} size="lg">
        {history && (history.rows.length === 0 ? <p className="p-8 text-center text-[14.5px] text-[#6a7384]">No calibrations have been recorded yet.</p> :
          <div className="table-wrap m-5"><table className="data-table"><thead><tr><th>Calibrated</th><th>Next due</th><th>Certificate</th><th>By</th><th></th></tr></thead>
            <tbody>{history.rows.map(r => <tr key={r.id}><td>{formatDate(r.calibratedOn)}</td><td>{formatDate(r.dueOn)}</td><td>{r.certificateNumber || '—'}</td><td>{r.performedBy || '—'}</td>
              <td className="text-right">{r.fileId && <button className="btn-ghost btn-sm" onClick={() => api.openFile(r.fileId).catch((e: any) => showToast(e.message, 'error'))}><FileText size={15} />View</button>}</td></tr>)}</tbody></table></div>)}
      </Modal>
      <ConfirmDialog isOpen={!!retire} onClose={() => setRetire(null)} danger title="Retire this equipment?" message="It stays in the history but no longer sends calibration reminders." confirmLabel="Retire" onConfirm={async () => { await api.retireEquipment(retire.id); load(); }} />
    </div>
  );
}
