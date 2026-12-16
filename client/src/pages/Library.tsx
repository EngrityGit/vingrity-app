import React, { useEffect, useMemo, useState } from 'react';
import { Plus, ListPlus, BookOpen } from 'lucide-react';
import { api } from '../lib/api';
import { Modal, Input, Select, Textarea, SearchInput, EmptyState, PageLoader, SectionHeader, showToast, Tabs, ConfirmDialog, Badge } from '../components/ui';
import { loadLibrary, LibItem } from '../components/LibraryField';
import { CHIP } from '../utils/helpers';

const KINDS = [
  { id: 'procedure', label: 'Procedures', one: 'procedure', help: 'Company procedures. They appear as a dropdown in the report, so nobody has to guess the number or revision.' },
  { id: 'examination_std', label: 'Examination standards', one: 'examination standard', help: 'Codes the examination is performed to.' },
  { id: 'acceptance_std', label: 'Acceptance standards', one: 'acceptance standard', help: 'Codes the results are judged against.' },
  { id: 'client_spec', label: 'Client specifications', one: 'client specification', help: 'Client-specific documents. Link one to a client to show it only on that client’s jobs.' },
] as const;
type KindId = typeof KINDS[number]['id'];
const METHODS = ['MT', 'PT', 'UT', 'VT', 'RT', 'CI', 'TPI'];

export default function LibraryPage() {
  const [kind, setKind] = useState<KindId>('procedure');
  const [items, setItems] = useState<LibItem[] | null>(null);
  const [clients, setClients] = useState<any[]>([]);
  const [q, setQ] = useState(''); const [cat, setCat] = useState('');
  const [form, setForm] = useState<any | null>(null);
  const [bulk, setBulk] = useState<any | null>(null);
  const [del, setDel] = useState<LibItem | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => loadLibrary(true).then(setItems);
  useEffect(() => { load(); api.getClients().then(c => setClients(c.filter((x: any) => x.isActive))); }, []);
  const meta = KINDS.find(k => k.id === kind)!;
  const all = useMemo(() => (items || []).filter(i => i.kind === kind), [items, kind]);
  const categories = useMemo(() => [...new Set(all.map(i => i.category))].sort(), [all]);
  if (!items) return <PageLoader />;
  const list = all.filter(i => (!cat || i.category === cat) && `${i.code} ${i.title || ''} ${i.category}`.toLowerCase().includes(q.toLowerCase()));
  const blank = { kind, category: categories[0] || '', code: '', title: '', revision: '', methods: [] as string[], clientId: '' };

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { form.id ? await api.updateLibrary(form.id, form) : await api.addLibrary(form); showToast('Saved'); setForm(null); load(); }
    catch (err: any) { showToast(err.message, 'error'); }
    setBusy(false);
  };
  const saveBulk = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { const r = await api.bulkLibrary(bulk); showToast(`${r.added} added`); setBulk(null); load(); } catch (err: any) { showToast(err.message, 'error'); }
    setBusy(false);
  };
  const toggleM = (obj: any, set: (v: any) => void, m: string) => set({ ...obj, methods: obj.methods.includes(m) ? obj.methods.filter((x: string) => x !== m) : [...obj.methods, m] });
  const Methods = ({ obj, set }: { obj: any; set: (v: any) => void }) => (
    <div><span className="label">Used for (none selected = all methods)</span>
      <div className="flex flex-wrap gap-2">{METHODS.map(m => <button type="button" key={m} onClick={() => toggleM(obj, set, m)} aria-pressed={obj.methods.includes(m)}
        className={`px-3.5 min-h-[38px] rounded-lg border text-[14px] ${obj.methods.includes(m) ? 'bg-[#cee7ff] border-[#0071fe] text-[#004fb4] font-medium' : 'bg-white border-[#c9d1e0] text-[#3d4452]'}`}>{m}</button>)}</div></div>
  );

  return (
    <div className="animate-fade-in">
      <SectionHeader title="Library" description="The procedures, standards and client specifications your team picks from when writing reports."
        actions={<><button className="btn-secondary" onClick={() => setBulk({ kind, category: categories[0] || '', lines: '', methods: [], clientId: '' })}><ListPlus size={17} />Add several</button>
          <button className="btn-primary" onClick={() => setForm(blank)}><Plus size={18} />Add {meta.one}</button></>} />
      <Tabs value={kind} onChange={k => { setKind(k); setCat(''); setQ(''); }} tabs={KINDS.map(k => ({ id: k.id, label: k.label, count: (items || []).filter(i => i.kind === k.id).length }))} />
      <p className="text-[14.5px] text-[#6a7384] mt-4 mb-5 max-w-2xl">{meta.help}</p>
      <div className="flex flex-wrap gap-3 mb-5">
        <div className="w-full sm:w-72"><SearchInput value={q} onChange={setQ} placeholder="Search" /></div>
        <div className="w-full sm:w-52"><Select value={cat} onChange={e => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</Select></div>
      </div>

      {list.length === 0 ? <div className="card"><EmptyState icon={<BookOpen size={30} strokeWidth={1.5} />} title={`No ${meta.label.toLowerCase()} yet`} description="Add the first one, or paste several at once." action={<button className="btn-primary" onClick={() => setForm(blank)}><Plus size={18} />Add {meta.one}</button>} /></div> : (
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th>Category</th><th>{kind === 'procedure' ? 'Procedure no.' : 'Code'}</th><th className="hidden md:table-cell">Description</th>{kind === 'procedure' && <th>Rev.</th>}<th className="hidden sm:table-cell">Methods</th>{kind === 'client_spec' && <th className="hidden lg:table-cell">Client</th>}<th></th></tr></thead>
          <tbody>{list.map(i => (
            <tr key={i.id}>
              <td><Badge className={CHIP.grey}>{i.category}</Badge></td>
              <td className="font-medium">{i.code}</td>
              <td className="hidden md:table-cell text-[#3d4452]">{i.title || '—'}</td>
              {kind === 'procedure' && <td>{i.revision || '—'}</td>}
              <td className="hidden sm:table-cell text-[#3d4452]">{i.methods.length ? i.methods.join(', ') : 'All'}</td>
              {kind === 'client_spec' && <td className="hidden lg:table-cell text-[#3d4452]">{i.clientName || 'Any client'}</td>}
              <td className="text-right whitespace-nowrap"><button className="btn-ghost btn-sm" onClick={() => setForm({ ...i, title: i.title || '', revision: i.revision || '', clientId: i.clientId || '' })}>Edit</button>
                <button className="btn-ghost btn-sm !text-[#a7261b]" onClick={() => setDel(i)}>Remove</button></td>
            </tr>))}</tbody></table></div>)}

      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?.id ? `Edit ${meta.one}` : `Add ${meta.one}`}>
        {form && <form onSubmit={save} className="p-6 space-y-4">
          <div><Input label={kind === 'procedure' ? 'Procedure number' : 'Code or name'} value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} required autoFocus placeholder={kind === 'procedure' ? 'e.g. VIN-MT-001' : 'e.g. ASME V Article 7'} /></div>
          <Input label="Description (optional)" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
          <div className="grid sm:grid-cols-2 gap-4">
            <div><Input label="Category" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} list="lib-cats" placeholder="e.g. ASME, CSA, Client specific" required /><datalist id="lib-cats">{categories.map(c => <option key={c} value={c} />)}</datalist><p className="help">Pick one or type a new category.</p></div>
            {kind === 'procedure' && <Input label="Revision" value={form.revision} onChange={e => setForm({ ...form, revision: e.target.value })} />}
            {kind === 'client_spec' && <Select label="Client (optional)" value={form.clientId} onChange={e => setForm({ ...form, clientId: e.target.value })}><option value="">Any client</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}
          </div>
          <Methods obj={form} set={setForm} />
          <div className="flex justify-end gap-3 pt-1"><button type="button" className="btn-secondary" onClick={() => setForm(null)}>Cancel</button><button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
        </form>}
      </Modal>

      <Modal isOpen={!!bulk} onClose={() => setBulk(null)} title={`Add several ${meta.label.toLowerCase()}`}>
        {bulk && <form onSubmit={saveBulk} className="p-6 space-y-4">
          <Textarea label="One per line" value={bulk.lines} onChange={e => setBulk({ ...bulk, lines: e.target.value })} className="[&_textarea]:min-h-[150px]" placeholder={'ASME V Article 7 | Magnetic particle examination\nASTM E 709'} hint="Optional description after a “|” on each line." required />
          <div><Input label="Category" value={bulk.category} onChange={e => setBulk({ ...bulk, category: e.target.value })} list="lib-cats" required /></div>
          {kind === 'client_spec' && <Select label="Client (optional)" value={bulk.clientId} onChange={e => setBulk({ ...bulk, clientId: e.target.value })}><option value="">Any client</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}
          <Methods obj={bulk} set={setBulk} />
          <div className="flex justify-end gap-3"><button type="button" className="btn-secondary" onClick={() => setBulk(null)}>Cancel</button><button className="btn-primary" disabled={busy}>Add to list</button></div>
        </form>}
      </Modal>
      <ConfirmDialog isOpen={!!del} onClose={() => setDel(null)} danger title="Remove from the list?" message={`“${del?.code}” will no longer appear in dropdowns. Existing reports are not changed.`} confirmLabel="Remove" onConfirm={async () => { await api.deleteLibrary(del!.id); load(); }} />
    </div>
  );
}
