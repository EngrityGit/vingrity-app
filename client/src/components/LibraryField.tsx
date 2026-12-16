import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Check, Plus } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { showToast } from './ui';
import { cn } from '../utils/helpers';

export interface LibItem { id: string; kind: string; category: string; code: string; title?: string; revision?: string; methods: string[]; clientId?: string | null; clientName?: string }

// Shared cache so every field on the page uses one request
let cache: LibItem[] | null = null;
let inflight: Promise<LibItem[]> | null = null;
const listeners = new Set<(l: LibItem[]) => void>();
export async function loadLibrary(force = false): Promise<LibItem[]> {
  if (cache && !force) return cache;
  if (!inflight || force) inflight = api.getLibrary().then(l => { cache = l; listeners.forEach(f => f(l)); return l; }).finally(() => { inflight = null; });
  return inflight;
}
export function useLibrary() {
  const [items, setItems] = useState<LibItem[]>(cache || []);
  useEffect(() => { listeners.add(setItems); loadLibrary().then(setItems).catch(() => {}); return () => { listeners.delete(setItems); }; }, []);
  return items;
}

const OTHER = 'Other';

/**
 * Dropdown from the shared library, with free typing and "add to list".
 * multi: several codes can be picked and are joined with "; ".
 */
export function LibraryField({ label, kind, value, onChange, onPick, method, clientId, multi = false, placeholder, span, hint }: {
  label: string; kind: 'procedure' | 'examination_std' | 'acceptance_std' | 'client_spec'; value: string; onChange: (v: string) => void;
  onPick?: (item: LibItem) => void; method?: string; clientId?: string | null; multi?: boolean; placeholder?: string; span?: boolean; hint?: string;
}) {
  const { user } = useAuthStore();
  const items = useLibrary();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [newCat, setNewCat] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const manager = user?.role === 'admin' || user?.role === 'supervisor';
  const canAdd = kind !== 'procedure' || manager;

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, []);

  const list = useMemo(() => items.filter(i => i.kind === kind && (!method || !i.methods.length || i.methods.includes(method)) && (!i.clientId || i.clientId === clientId)), [items, kind, method, clientId]);
  const categories = useMemo(() => [...new Set(items.filter(i => i.kind === kind).map(i => i.category))].sort(), [items, kind]);
  const shown = list.filter(i => !q || `${i.code} ${i.title || ''} ${i.category}`.toLowerCase().includes(q.toLowerCase()));
  const groups = useMemo(() => { const g: Record<string, LibItem[]> = {}; shown.forEach(i => (g[i.category] ||= []).push(i)); return Object.entries(g); }, [shown]);

  const tokens = multi ? value.split(/\s*;\s*/).filter(Boolean) : value ? [value] : [];
  const has = (code: string) => tokens.some(t => t.toLowerCase() === code.toLowerCase());
  const pick = (it: LibItem) => {
    if (multi) onChange(has(it.code) ? tokens.filter(t => t.toLowerCase() !== it.code.toLowerCase()).join('; ') : [...tokens, it.code].join('; '));
    else { onChange(it.code); setOpen(false); setQ(''); }
    onPick?.(it);
  };

  const exact = list.some(i => i.code.toLowerCase() === q.trim().toLowerCase());
  const add = async () => {
    setBusy(true);
    try {
      const it = await api.addLibrary({ kind, code: q.trim(), category: newCat || (kind === 'client_spec' ? 'Client specific' : OTHER), clientId: kind === 'client_spec' ? clientId || null : null, methods: [] });
      await loadLibrary(true); pick(it); setQ(''); showToast('Added to the list');
    } catch (e: any) { showToast(e.message, 'error'); }
    setBusy(false);
  };

  return (
    <div className={cn(span && 'sm:col-span-2')} ref={ref}>
      <label className="label">{label}</label>
      <div className="relative">
        <input className="input-field pr-11" value={value} placeholder={placeholder || 'Choose from the list or type'} onChange={e => onChange(e.target.value)} onFocus={() => setOpen(true)} />
        <button type="button" onClick={() => setOpen(o => !o)} className="absolute right-1 top-1/2 -translate-y-1/2 p-2.5 text-[#6a7384] hover:text-[#1b1b1b]" aria-label={`Open ${label} list`} aria-expanded={open}>
          <ChevronDown size={16} className={cn('transition-transform', open && 'rotate-180')} />
        </button>
        {open && (
          <div className="absolute z-30 left-0 right-0 mt-1.5 bg-white rounded-xl shadow-xl animate-scale-in overflow-hidden" style={{ border: '1px solid var(--border)', minWidth: 300 }}>
            <div className="p-2" style={{ borderBottom: '1px solid var(--border)' }}>
              <input autoFocus className="input-field !min-h-[38px]" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (shown.length === 1) pick(shown[0]); else if (q.trim() && !exact && canAdd) add(); } }} />
            </div>
            <div className="max-h-64 overflow-y-auto">
              {groups.length === 0 && <p className="px-4 py-4 text-[14px] text-[#6a7384]">{list.length ? 'No match.' : 'The list is empty.'}{canAdd ? ' Type a name below to add it.' : ' You can still type your own in the field.'}</p>}
              {groups.map(([cat, its]) => (
                <div key={cat}>
                  <div className="px-4 pt-2.5 pb-1 text-[12px] font-medium text-[#6a7384]">{cat}</div>
                  {its.map(i => (
                    <button type="button" key={i.id} onClick={() => pick(i)} className={cn('w-full text-left px-4 py-2 flex items-start gap-3 hover:bg-[#f4f7fc]', has(i.code) && 'bg-[#f2f8ff]')}>
                      <span className="w-4 pt-0.5 flex-shrink-0 text-[#0071fe]">{has(i.code) && <Check size={15} />}</span>
                      <span className="min-w-0"><span className="block text-[14.5px]">{i.code}{i.revision ? <span className="text-[#6a7384]"> · Rev {i.revision}</span> : null}</span>
                        {i.title && <span className="block text-[12.5px] text-[#6a7384]">{i.title}</span>}</span>
                    </button>))}
                </div>))}
            </div>
            {canAdd && q.trim() && !exact && (
              <div className="p-3 flex flex-wrap items-center gap-2" style={{ borderTop: '1px solid var(--border)', background: '#f8faff' }}>
                <span className="text-[13.5px] flex-1 min-w-[140px]">Add “{q.trim()}” to the list</span>
                {kind !== 'client_spec' && <select className="input-field !w-auto !min-h-[34px] !py-1 text-[13.5px]" value={newCat} onChange={e => setNewCat(e.target.value)} aria-label="Category">
                  <option value="">Other</option>{categories.filter(c => c !== OTHER).map(c => <option key={c}>{c}</option>)}</select>}
                <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={add}><Plus size={14} />Add</button>
              </div>)}
            {multi && <div className="px-4 py-2 text-[12.5px] text-[#6a7384]" style={{ borderTop: '1px solid var(--border)' }}>You can pick more than one.</div>}
          </div>)}
      </div>
      {hint && <p className="help">{hint}</p>}
    </div>
  );
}
