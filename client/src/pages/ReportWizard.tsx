import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  ChevronRight, ChevronLeft, Check, Eye, EyeOff, Save, Send,
  Plus, Trash2, X, Search, UserPlus, AlertTriangle, Sparkles,
  Pencil, Camera, ImagePlus, CloudOff,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { showToast, Spinner, FileUploadZone, Modal, Notice } from '../components/ui';
import { cn } from '../utils/helpers';
import { ReportPreview } from './ReportPreview';
import ReviewPanel from '../components/ReviewPanel';
import PhotoEditor from '../components/PhotoEditor';
import { LibraryField } from '../components/LibraryField';
import { CalBlocksEditor, ProbeRowsEditor, RailResultsEditor, newRailRow, initialsOf, RAIL_CAL_DEFAULTS, RAIL_PROBE_DEFAULTS, CalBlock, ProbeRow, RailRow } from '../components/RailUT';
import DigitalSignatureBlock, { DigitalSignatureData } from '../components/DigitalSignature';
import { MicButton } from '../components/Dictation';
import { WField, WSelect, WTextarea, SDiv } from '../components/FormFields';
import { CiPrepStep, CiConditionsStep, CiSystemStep, CiTestsStep } from '../components/CoatingSteps';
import { TpiDetailsStep, TpiActivitiesStep, TpiConcernsStep, TpiOutcomeStep } from '../components/TpiSteps';
import { CI_DEFAULTS, TPI_DEFAULTS, summaryCI, summaryTPI } from '../lib/coating';
import { Clock } from 'lucide-react';
import { compressImage } from '../lib/image';
import { idbGet, idbSet, idbDel, photosFor, newId, allDrafts, LocalDraft } from '../lib/offline';
import { saveDraftLocal, syncDraft, onSynced, startSyncEngine } from '../lib/sync';
import { useSyncStore } from '../store/sync';
import type { Job, Client } from '../types';

// ─── Types ────────────────────────────────────────────────────────────────────
interface WizardStep { id: string; label: string; icon: string }
interface WeldRow { itemNo: string; drawingIso: string; size: string; weldId: string; welderId: string; material: string; acceptReject: string; comments: string }
interface TMLRow { tmlId: string; location: string; reading1: string; reading2: string; reading3: string; minReading: string; nominalThk: string; acceptReject: string; comments: string }
interface VTRow { itemNo: string; weldId: string; jointType: string; size: string; material: string; defectType: string; acceptReject: string; comments: string }
interface AttachmentItem { id: string; url: string; originalName: string; mimetype: string; size: number; caption: string; clientRef?: string | null }

// ─── Steps ────────────────────────────────────────────────────────────────────
const STEPS: Record<string, WizardStep[]> = {
  MT: [
    { id: 'job_info',    label: 'Job Info',    icon: '' },
    { id: 'equipment',   label: 'Equipment',   icon: '' },
    { id: 'test_medium', label: 'Test Medium', icon: '' },
    { id: 'results',     label: 'Results',     icon: '' },
    { id: 'photos',      label: 'Photos',      icon: '' },
    { id: 'signoff',     label: 'Sign-off',    icon: '' },
    { id: 'preview',     label: 'Preview',     icon: '' },
  ],
  PT: [
    { id: 'job_info', label: 'Job Info',  icon: '' },
    { id: 'surface',  label: 'Surface',   icon: '' },
    { id: 'method',   label: 'Method',    icon: '' },
    { id: 'results',  label: 'Results',   icon: '' },
    { id: 'photos',   label: 'Photos',    icon: '' },
    { id: 'signoff',  label: 'Sign-off',  icon: '' },
    { id: 'preview',  label: 'Preview',   icon: '' },
  ],
  UT: [
    { id: 'job_info',     label: 'Job Info',     icon: '' },
    { id: 'equipment',    label: 'Equipment',    icon: '' },
    { id: 'results_tml',  label: 'TML Results',  icon: '' },
    { id: 'results_weld', label: 'Weld Results', icon: '' },
    { id: 'photos',       label: 'Photos',       icon: '' },
    { id: 'signoff',      label: 'Sign-off',     icon: '' },
    { id: 'preview',      label: 'Preview',      icon: '' },
  ],
  RAIL: [
    { id: 'job_info',     label: 'Job Info',          icon: '' },
    { id: 'equipment',    label: 'Equipment',         icon: '' },
    { id: 'probes',       label: 'Probe & Technique', icon: '' },
    { id: 'results_rail', label: 'Results',           icon: '' },
    { id: 'photos',       label: 'More Photos',       icon: '' },
    { id: 'signoff',      label: 'Sign-off',          icon: '' },
    { id: 'preview',      label: 'Preview',           icon: '' },
  ],
  CI: [
    { id: 'job_info',    label: 'Job Info',        icon: '' },
    { id: 'ci_env',      label: 'Conditions',      icon: '' },
    { id: 'ci_prep',     label: 'Prep & Profile',  icon: '' },
    { id: 'ci_system',   label: 'Coating & DFT',   icon: '' },
    { id: 'ci_tests',    label: 'Adhesion & Checks', icon: '' },
    { id: 'photos',      label: 'Photos',          icon: '' },
    { id: 'signoff',     label: 'Sign-off',        icon: '' },
    { id: 'preview',     label: 'Preview',         icon: '' },
  ],
  TPI: [
    { id: 'job_info',       label: 'Job Info',       icon: '' },
    { id: 'tpi_details',    label: 'General',        icon: '' },
    { id: 'tpi_activities', label: 'Items & Activities', icon: '' },
    { id: 'tpi_concerns',   label: 'Concerns',       icon: '' },
    { id: 'tpi_outcome',    label: 'Conclusion',     icon: '' },
    { id: 'photos',         label: 'Photos',         icon: '' },
    { id: 'signoff',        label: 'Sign-off',       icon: '' },
    { id: 'preview',        label: 'Preview',        icon: '' },
  ],
  VT: [
    { id: 'job_info', label: 'Job Info', icon: '' },
    { id: 'setup',    label: 'Setup',    icon: '' },
    { id: 'results',  label: 'Results',  icon: '' },
    { id: 'photos',   label: 'Photos',   icon: '' },
    { id: 'signoff',  label: 'Sign-off', icon: '' },
    { id: 'preview',  label: 'Preview',  icon: '' },
  ],
};

function defaultWeldRows(n = 5): WeldRow[] {
  return Array.from({ length: n }, (_, i) => ({
    itemNo: String(i + 1), drawingIso: '', size: '', weldId: '', welderId: '', material: '', acceptReject: '', comments: '',
  }));
}
function defaultTMLRows(n = 5): TMLRow[] {
  return Array.from({ length: n }, (_, i) => ({
    tmlId: String(i + 1), location: '', reading1: '', reading2: '', reading3: '', minReading: '', nominalThk: '', acceptReject: '', comments: '',
  }));
}
function defaultVTRows(n = 5): VTRow[] {
  return Array.from({ length: n }, (_, i) => ({
    itemNo: String(i + 1), weldId: '', jointType: '', size: '', material: '', defectType: '', acceptReject: '', comments: '',
  }));
}

// ─── Client Combobox ─────────────────────────────────────────────────────────
interface ClientComboProps {
  clients: Client[]; value: string;
  onChange: (name: string) => void;
  onClientAdded: (c: Client) => void;
}
const ClientCombo = React.memo(function ClientCombo({ clients, value, onChange, onClientAdded }: ClientComboProps) {
  const [open, setOpen]     = useState(false);
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [saving, setSaving]   = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const filtered = clients.filter(c => (c.name || '').toLowerCase().includes(search.toLowerCase()));

  const handleAdd = async () => {
    if (!newName.trim()) return;
    setSaving(true);
    try {
      const created = await api.createClient({ name: newName.trim() });
      onClientAdded(created);
      onChange(created.name);
      setNewName(''); setAdding(false); setOpen(false);
      showToast('Client added');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    }
    setSaving(false);
  };

  return (
    <div className="sm:col-span-2 relative" ref={ref}>
      <label className="label">Client<span className="text-red-700 ml-0.5">*</span></label>
      <button type="button" onClick={() => setOpen(o => !o)}
        className={cn('input-field flex items-center justify-between text-left cursor-pointer w-full', !value && 'opacity-60')}>
        <span>{value || 'Select or add a client...'}</span>
        <svg className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-muted)' }} viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </button>
      {open && (
        <div className="absolute z-50 w-full mt-1 rounded-xl shadow-2xl overflow-hidden animate-scale-in"
          style={{ background: 'var(--bg-option)', border: '1px solid var(--border-inp)' }}>
          <div className="p-2" style={{ borderBottom: '1px solid var(--border)' }}>
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
              <input autoFocus value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Search clients..." className="input-field text-sm pl-8 py-1.5" />
            </div>
          </div>
          <div className="max-h-48 overflow-y-auto">
            {filtered.length === 0 && <div className="px-3 py-3 text-xs text-center" style={{ color: 'var(--text-muted)' }}>No clients found</div>}
            {filtered.map(c => (
              <button key={c.id} type="button"
                onClick={() => { onChange(c.name); setOpen(false); setSearch(''); }}
                className={cn('w-full text-left px-3 py-2.5 text-sm transition-colors flex items-center gap-2',
                  value === c.name ? 'text-[#0071fe]' : '')}
                style={{ background: value === c.name ? 'rgba(0,122,254,0.1)' : undefined }}>
                {value === c.name && <Check size={12} className="text-[#0071fe] flex-shrink-0" />}
                <span style={{ color: 'var(--text-primary)' }}>{c.name}</span>
              </button>
            ))}
          </div>
          <div style={{ borderTop: '1px solid var(--border)', padding: '8px' }}>
            {!adding ? (
              <button type="button" onClick={() => setAdding(true)}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-[#0071fe] transition-colors hover:bg-[rgba(0,122,254,0.08)]">
                <UserPlus size={14} /> Add new client...
              </button>
            ) : (
              <div className="flex gap-2">
                <input autoFocus value={newName} onChange={e => setNewName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleAdd()}
                  placeholder="Company name..." className="input-field text-sm py-1.5 flex-1" />
                <button type="button" onClick={handleAdd} disabled={saving || !newName.trim()}
                  className="btn-primary px-3 py-1.5 text-sm disabled:opacity-50">
                  {saving ? <Spinner size="sm" /> : 'Add'}
                </button>
                <button type="button" onClick={() => { setAdding(false); setNewName(''); }}
                  className="btn-secondary px-2 py-1.5">
                  <X size={14} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

// ─── Job Combobox ─────────────────────────────────────────────────────────────
interface JobComboProps {
  jobs: Job[]; value: string;
  onChange: (jobNumber: string, job: Job | undefined) => void;
}
const JobCombo = React.memo(function JobCombo({ jobs, value, onChange }: JobComboProps) {
  const [open, setOpen]     = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const selected = jobs.find(j => j.jobNumber === value);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const filtered = jobs.filter(j =>
    (j.jobNumber || '').toLowerCase().includes(search.toLowerCase()) ||
    (j.title || '').toLowerCase().includes(search.toLowerCase()) ||
    (j.clientName || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="sm:col-span-2 relative" ref={ref}>
      <label className="label">Select Job<span className="text-red-700 ml-0.5">*</span></label>
      <button type="button" onClick={() => setOpen(o => !o)}
        className={cn('input-field flex items-center justify-between text-left cursor-pointer w-full', !selected && 'opacity-60')}>
        {selected ? (
          <span className="flex items-center gap-2">
            <span className="font-mono text-[#0071fe] text-xs">{selected.jobNumber}</span>
            <span style={{ color: 'var(--text-primary)' }}>{selected.title}</span>
          </span>
        ) : <span>Select a job...</span>}
        <svg className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-muted)' }} viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </button>
      {open && (
        <div className="absolute z-50 w-full mt-1 rounded-xl shadow-2xl overflow-hidden animate-scale-in"
          style={{ background: 'var(--bg-option)', border: '1px solid var(--border-inp)' }}>
          <div className="p-2" style={{ borderBottom: '1px solid var(--border)' }}>
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
              <input autoFocus value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Search by number, title or client..." className="input-field text-sm pl-8 py-1.5" />
            </div>
          </div>
          <div className="max-h-56 overflow-y-auto">
            {filtered.length === 0 && <div className="px-3 py-3 text-xs text-center" style={{ color: 'var(--text-muted)' }}>No jobs found</div>}
            {filtered.map(j => (
              <button key={j.id} type="button"
                onClick={() => { onChange(j.jobNumber, j); setOpen(false); setSearch(''); }}
                className="w-full text-left px-3 py-2.5 transition-colors"
                style={{ background: value === j.jobNumber ? 'rgba(0,122,254,0.1)' : undefined }}>
                <div className="flex items-center gap-2">
                  {value === j.jobNumber && <Check size={12} className="text-[#0071fe] flex-shrink-0" />}
                  <span className="font-mono text-xs text-[#0071fe]">{j.jobNumber}</span>
                  <span className="text-sm truncate" style={{ color: 'var(--text-primary)' }}>{j.title}</span>
                </div>
                {j.clientName && <div className="text-xs mt-0.5 pl-4" style={{ color: 'var(--text-muted)' }}>{j.clientName}</div>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

// ─── Table Cell Input ─────────────────────────────────────────────────────────
interface CellInputProps {
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  style?: React.CSSProperties;
}
const CellInput = React.memo(function CellInput({ value, onCommit, placeholder, style }: CellInputProps) {
  const [local, setLocal] = useState(value);
  const dirty = useRef(false);

  useEffect(() => {
    if (!dirty.current) setLocal(value);
  }, [value]);

  return (
    <input
      value={local}
      placeholder={placeholder}
      onChange={e => { setLocal(e.target.value); dirty.current = true; }}
      onBlur={() => { if (dirty.current) { onCommit(local); dirty.current = false; } }}
      className="w-full bg-transparent border-b text-xs px-1.5 py-1 focus:outline-none focus:border-[#0071fe] transition-colors"
      style={{ borderColor: 'var(--border)', color: 'var(--text-primary)', ...style }}
    />
  );
});

// ─── Results Table ────────────────────────────────────────────────────────────
interface TableColumn { key: string; label: string; width?: string }
interface ResultsTableProps {
  rowsKey: string;
  columns: TableColumn[];
  rows: Record<string, string>[];
  onUpdateRow: (idx: number, key: string, val: string) => void;
  onAddRow: () => void;
  onAddRange?: (ids: string[], result: string) => void;
  onRemoveRow: (idx: number) => void;
}
const ResultsTable = React.memo(function ResultsTable({ rowsKey: _, columns, rows, onUpdateRow, onAddRow, onAddRange, onRemoveRow }: ResultsTableProps) {
  const [range, setRange] = useState(false);
  const [rf, setRf] = useState({ prefix: '', from: '', to: '', result: '' });
  const makeRange = () => {
    const a = parseInt(rf.from, 10), b = parseInt(rf.to, 10);
    if (isNaN(a) || isNaN(b) || b < a) { showToast('Enter a start and end number, for example 169 to 176', 'error'); return; }
    if (b - a >= 100) { showToast('Add up to 100 at a time', 'error'); return; }
    const width = rf.from.trim().length;
    onAddRange?.(Array.from({ length: b - a + 1 }, (_, i) => `${rf.prefix}${String(a + i).padStart(width, '0')}`), rf.result);
    setRange(false);
  };
  return (
    <div className="sm:col-span-2">
      <div className="flex items-center justify-between mb-2">
        <label className="label mb-0">Examination Results Table</label>
        <div className="flex gap-2">
          {onAddRange && <button type="button" onClick={() => setRange(r => !r)} className="btn-secondary btn-sm">Add a range</button>}
          <button type="button" onClick={onAddRow} className="btn-secondary btn-sm"><Plus size={14} /> Add row</button>
        </div>
      </div>
      {range && (
        <div className="mb-3 p-3 rounded-lg border border-[#cee7ff] bg-[#f2f8ff] grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
          <div className="col-span-2 sm:col-span-1"><label className="label">ID starts with</label><input className="input-field" value={rf.prefix} placeholder="WE-05-" onChange={e => setRf({ ...rf, prefix: e.target.value })} /></div>
          <div><label className="label">From</label><input className="input-field" inputMode="numeric" value={rf.from} placeholder="169" onChange={e => setRf({ ...rf, from: e.target.value })} /></div>
          <div><label className="label">To</label><input className="input-field" inputMode="numeric" value={rf.to} placeholder="176" onChange={e => setRf({ ...rf, to: e.target.value })} /></div>
          <div><label className="label">Result</label><select className="input-field" value={rf.result} onChange={e => setRf({ ...rf, result: e.target.value })}><option value="">Leave blank</option><option value="Accept">Accept</option></select></div>
          <button type="button" className="btn-primary" onClick={makeRange}>Add rows</button>
        </div>)}
      <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border)', background: 'var(--bg-input)' }}>
        <table className="w-full text-xs" style={{ minWidth: '600px' }}>
          <thead>
            <tr style={{ background: 'rgba(0,122,254,0.12)', borderBottom: '1px solid var(--border)' }}>
              {columns.map(c => (
                <th key={c.key} className="px-2.5 py-2 text-left font-bold uppercase tracking-wide"
                  style={{ fontSize: '10px', color: 'var(--text-secondary)', minWidth: c.width || '80px', whiteSpace: 'nowrap' }}>
                  {c.label}
                </th>
              ))}
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} style={{ borderBottom: '1px solid var(--border)', background: i % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.01)' }}>
                {columns.map(c => (
                  <td key={c.key} className="px-1 py-1" style={{ minWidth: c.width || '80px' }}>
                    {c.key === 'acceptReject' ? (
                      <div className="relative">
                        <select
                          value={row[c.key] || ''}
                          onChange={e => onUpdateRow(i, c.key, e.target.value)}
                          className="w-full bg-transparent border-b text-xs px-1.5 py-1 focus:outline-none appearance-none cursor-pointer pr-5"
                          style={{
                            borderColor: 'var(--border)',
                            color: row[c.key] === 'Accept' ? '#16a34a' : row[c.key] === 'Reject' ? '#dc2626' : 'var(--text-secondary)',
                            fontWeight: row[c.key] ? '700' : '400',
                          }}>
                          <option value="">—</option>
                          <option value="Accept">✓ Accept</option>
                          <option value="Reject">✗ Reject</option>
                          <option value="N/A">N/A</option>
                        </select>
                        <svg className="pointer-events-none absolute right-0.5 top-1/2 -translate-y-1/2 w-3 h-3" style={{ color: 'var(--text-muted)' }} viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
                        </svg>
                      </div>
                    ) : (
                      <CellInput
                        value={row[c.key] || ''}
                        onCommit={v => onUpdateRow(i, c.key, v)}
                        style={{ minWidth: c.width || '60px' }}
                      />
                    )}
                  </td>
                ))}
                <td className="px-1">
                  <button type="button" onClick={() => onRemoveRow(i)}
                    className="p-1 rounded transition-colors hover:text-red-700"
                    style={{ color: 'var(--text-muted)' }}>
                    <Trash2 size={12} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
});

// ─── Photo Item (stable caption editing) ─────────────────────────────────────
interface PhotoItemProps {
  att: AttachmentItem;
  onDelete: (id: string) => void;
  onCaption: (id: string, caption: string) => void;
}

/** Plain-language summary written from the results table. No AI needed. */
function autoSummary(type: string, d: Record<string, any>): { text: string; meets: 'Yes' | 'No' | null } {
  if (type === 'CI') return summaryCI(d);
  if (type === 'TPI') return summaryTPI(d);
  const rows: any[] = type === 'UT' && d.utVariant === 'rail' ? (d.railRows || []) : type === 'VT' ? (d.vtRows?.length ? d.vtRows : d.weldRows || []) : (d.weldRows || []);
  const used = rows.filter(r => Object.values(r).some(v => String(v ?? '').trim()));
  const tml = (d.tmlRows || []).filter((r: any) => Object.values(r).some(v => String(v ?? '').trim()));
  if (!used.length && !tml.length) return { text: '', meets: null };
  const rej = used.filter(r => /^reject/i.test(String(r.acceptReject || '')));
  const acc = used.filter(r => /^accept/i.test(String(r.acceptReject || '')));
  const id = (r: any) => r.weldId || r.itemNo || 'item';
  const method = ({ MT: 'Magnetic particle', PT: 'Liquid penetrant', UT: 'Ultrasonic', VT: 'Visual', RT: 'Radiographic' } as Record<string, string>)[type] || 'The';
  const parts: string[] = [];
  const total = used.length;
  if (total) {
    parts.push(`${method} examination was performed on ${total} item${total === 1 ? '' : 's'}${d.examinationStd ? ` in accordance with ${d.examinationStd}` : ''}${d.acceptanceStd ? ` and evaluated to ${d.acceptanceStd}` : ''}.`);
    if (!rej.length) parts.push(total === 1 ? 'The item examined was found acceptable.' : acc.length === total ? 'All items examined were found acceptable.' : `${acc.length} of ${total} items were found acceptable; the remainder have no result recorded.`);
    else {
      parts.push(`${acc.length} item${acc.length === 1 ? ' was' : 's were'} accepted and ${rej.length} ${rej.length === 1 ? 'was' : 'were'} rejected.`);
      parts.push(`Rejected: ${rej.map(r => `${id(r)}${r.comments ? ` (${String(r.comments).trim()})` : ''}`).join('; ')}.`);
    }
  }
  if (tml.length) {
    const mins = tml.map((r: any) => ({ id: r.tmlId, v: parseFloat(r.minReading) })).filter((x: any) => !isNaN(x.v));
    if (mins.length) { const lo = mins.reduce((a: any, b: any) => (b.v < a.v ? b : a)); parts.push(`${tml.length} thickness reading location${tml.length === 1 ? '' : 's'} recorded; the lowest reading was ${lo.v}${lo.id ? ` at ${lo.id}` : ''}.`); }
    else parts.push(`${tml.length} thickness reading location${tml.length === 1 ? '' : 's'} recorded.`);
  }
  return { text: parts.join(' '), meets: used.length ? (rej.length ? 'No' : 'Yes') : null };
}

/** Summary box shown directly under the results table. */
function ResultsSummary({ data, aiCtx, onText, onWrite, setMeets, meetsLabel = 'Meets code requirements?', title = 'Results summary', textLabel = 'Brief summary of the results' }: { data: Record<string, any>; aiCtx: Record<string, unknown>; onText: (t: string) => void; onWrite: () => void; setMeets: (v: string) => void; meetsLabel?: string; title?: string; textLabel?: string }) {
  return (
    <>
      <SDiv label={title} />
      <WTextarea label={textLabel} value={data.conclusion} onChange={e => onText(e.target.value)} rows={4} span aiKind="conclusion" aiContext={aiCtx} onText={onText} />
      <div className="sm:col-span-2 -mt-2 flex flex-wrap items-center gap-3">
        <button type="button" className="btn-secondary btn-sm" onClick={onWrite}>Write from results</button>
        <span className="text-[13.5px]" style={{ color: 'var(--text-muted)' }}>{data.conclusionAuto ? 'Written from your results. It updates as you change them, until you edit the text.' : 'You edited this text. Press the button to write it again from the results.'}</span>
      </div>
      <WSelect label={meetsLabel} value={data.meetsCodeReqs} onChange={e => setMeets(e.target.value)} options={['Yes', 'No']} />
    </>
  );
}

/** One-line summary of results, used as context when the AI drafts the conclusion. */
function summarizeResults(type: string, d: Record<string, any>): string {
  if (type === 'CI' || type === 'TPI') return (type === 'CI' ? summaryCI(d) : summaryTPI(d)).text;
  const rows: any[] = type === 'UT' && d.utVariant === 'rail' ? (d.railRows || []) : type === 'UT' ? [...(d.weldRows || []), ...(d.tmlRows || [])] : type === 'VT' ? (d.vtRows?.length ? d.vtRows : d.weldRows || []) : (d.weldRows || []);
  const used = rows.filter(r => Object.values(r).some(v => String(v ?? '').trim()));
  if (!used.length) return '';
  const rej = used.filter(r => /^reject/i.test(String(r.acceptReject || '')));
  const acc = used.filter(r => /^accept/i.test(String(r.acceptReject || '')));
  return `${used.length} item(s) examined: ${acc.length} accepted, ${rej.length} rejected${rej.length ? ` (${rej.map(r => `${r.weldId || r.tmlId || r.itemNo || 'item'}${r.comments ? ': ' + r.comments : ''}`).join('; ')})` : ''}`;
}

const PhotoItem = React.memo(function PhotoItem({ att, onDelete, onCaption }: PhotoItemProps) {
  const [cap, setCap] = useState(att.caption || '');
  return (
    <div className="relative group rounded-xl overflow-hidden border" style={{ borderColor: 'var(--border)', background: 'var(--bg-card)' }}>
      <div className="relative aspect-video overflow-hidden">
        <img src={att.url} alt={att.originalName} className="w-full h-full object-cover" />
        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
          <button type="button" onClick={() => onDelete(att.id)}
            className="p-2 rounded-lg bg-white text-[#a7261b] hover:bg-[#fdeceb] transition-colors" aria-label="Remove photo">
            <X size={14} />
          </button>
        </div>
      </div>
      <div className="p-2">
        <input
          value={cap}
          onChange={e => setCap(e.target.value)}
          onBlur={() => onCaption(att.id, cap)}
          placeholder="Note about this photo"
          className="w-full text-[14px] bg-transparent border-b focus:outline-none focus:border-[#0071fe] transition-colors py-1.5"
          style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
        />
      </div>
    </div>
  );
});

// ─── Main Wizard ──────────────────────────────────────────────────────────────
export default function ReportWizard() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuthStore();

  const editId          = searchParams.get('edit');
  const preselectedType = searchParams.get('type') || 'MT';
  const preselectedJobId= searchParams.get('jobId') || '';

  const [type, setType]               = useState(preselectedType);
  const [step, setStep]               = useState(0);
  const [showPreview, setShowPreview] = useState(false);
  const [saving, setSaving]           = useState(false);
  const [reportId, setReportId]       = useState<string | null>(editId);
  const [jobs, setJobs]               = useState<Job[]>([]);
  const [clients, setClients]         = useState<Client[]>([]);
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [showSubmitWarning, setShowSubmitWarning] = useState(false);
  const isAdmin = user?.role === 'admin';
  const localParam = searchParams.get('local');
  const [localId, setLocalId] = useState<string>(() => localParam || newId());
  const [techSignature, setTechSignature] = useState<string | null>(null);
  const [authorId, setAuthorId] = useState<string | null>(null);
  const online = useSyncStore(st => st.online);
  const jobIdRef = useRef<string | null>(preselectedJobId || null);
  const baseline = useRef<string | null>(null);
  const baselinePending = useRef<boolean>(!!editId || !!localParam);
  const isAuthor = !authorId || authorId === user?.id;

  const startRail = preselectedType === 'UT' && searchParams.get('variant') === 'rail';
  const [data, setData] = useState<Record<string, any>>({
    utVariant: startRail ? 'rail' : '', calBlocks: (startRail ? RAIL_CAL_DEFAULTS.map(b => ({ ...b })) : []) as CalBlock[], probeRows: (startRail ? RAIL_PROBE_DEFAULTS.map(p => ({ ...p })) : []) as ProbeRow[], railRows: [] as RailRow[],
    couplantMfr: '', couplantBatch: '', cableType: '', cableLength: '', equipCalDue: '', testSurfaceTemp: '',
    client: '', clientPO: '', location: '', project: '',
    examinationDate: new Date().toISOString().split('T')[0],
    jobNumber: '', vinProcedure: '', vinProcedureRev: '',
    drawingNumber: '', examinationStd: '', acceptanceStd: '',
    vinDocNumber: '', clientSpec: '', examinedItems: '',
    uvLightMfr: '', uvLightModel: '', uvLightSN: '', uvLightCalDue: '',
    lightMtrMfr: '', lightMtrModel: '', lightMtrSN: '', lightMtrCalDue: '',
    blackLightBefore: '', whiteLightBg: '', blackLightAfter: '',
    magnetizingEquip: 'EM Yoke', magnetizingModel: '', magnetizingSN: '',
    liftTestVerified: 'Yes', calWeightSN: 'W-PT 1481', calWeight: '4.5 Kg',
    current: '', technique: 'Continuous', demagnetizeReq: '', tnom: '',
    testMediumType: 'Wet Flourescent', testMediumMfr: '', suspension: 'Water',
    powderColour: '', material: '', surfaceCondition: '', examLimitations: '',
    method: '', methodType: '', familyBrand: '', developerType: '',
    cleaningProduct: '', cleaningDetails: '', solvent: '',
    penetrantNo: '', developerNo: '', penetrantRemoverNo: '',
    surfacePrep: '', surfaceTemp: '', surfaceContaminants: '', surfacePrepComments: '',
    whiteLightEquip: '', whiteLightSN: '', isOver100fc: 'Yes',
    blackLightEquip: '', blackLightSN: '', outputOver1000: 'Yes',
    ambientLight: '', lessThan2fc: '',
    equipMfr: '', equipModel: '', equipSN: '',
    probeType: '', probeFreq: '', probeSN: '',
    couplingAgent: '', materialSpec: '', thickness: '',
    lightingEquip: '', lightLevel: '', examDistance: '', examAngle: '', visionCheck: '',
    ...CI_DEFAULTS, ...TPI_DEFAULTS,
    weldRows: defaultWeldRows(),
    tmlRows: defaultTMLRows(),
    vtRows: defaultVTRows(),
    scopeOfWork: '',
    conclusion: '', conclusionAuto: true, reportNumber: '',
    meetsCodeReqs: 'Yes',
    technicianName: user?.name || '', technicianCert: user?.certLevel || '', technicianReg: user?.certNumber || '',
    supervisorName: '', supervisorCert: '', supervisorReg: '',
    clientRepName: '', requireCWBReview: 'No', cwbSupervisorName: '', cwbLevel: '',
    authorSignatures: [] as DigitalSignatureData[],
  });

  // ── AI context, prefill, applying review fixes ──
  const dataRef = useRef(data); dataRef.current = data;
  const aiCtxScope = { method: type, client: data.client, location: data.location, project: data.project, examinedItems: data.examinedItems, examinationStd: data.examinationStd, acceptanceStd: data.acceptanceStd, procedure: data.vinProcedure };
  const aiCtxConclusion = { ...aiCtxScope, results: summarizeResults(type, data) };
  const updateSummary = (text: string, manual = true) => setData(d => ({ ...d, conclusion: text, conclusionAuto: !manual }));
  const writeSummary = () => { const a = autoSummary(type, dataRef.current); if (!a.text) { showToast('Add some results first', 'info'); return; } setData(d => ({ ...d, conclusion: a.text, conclusionAuto: true, meetsCodeReqs: a.meets || d.meetsCodeReqs })); };
  const summaryKey = JSON.stringify([data.weldRows, data.vtRows, data.tmlRows, data.railRows, data.utVariant, data.examinationStd, data.acceptanceStd, type,
    ...(type === 'CI' ? [data.dftRows, data.profileRows, data.envRows, data.adhesionRows, data.prepMethod, data.substrateMaterial, data.profileSpecMin, data.profileSpecMax, data.coatUnit, data.examinedItems] : []),
    ...(type === 'TPI' ? [data.tpiActivities, data.tpiConcerns, data.tpiOutcome, data.tpiReportStage, data.tpiVendor, data.project] : [])]);
  useEffect(() => {
    if (data.conclusionAuto !== true) return;
    const a = autoSummary(type, data);
    if (a.text !== data.conclusion || (a.meets && a.meets !== data.meetsCodeReqs)) setData(d => ({ ...d, conclusion: a.text, meetsCodeReqs: a.meets || d.meetsCodeReqs }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summaryKey, data.conclusionAuto]);
  const clientId = clients.find(c => c.name === data.client)?.id;

  // preview of the report number until the draft is saved
  useEffect(() => {
    if (reportId) return;
    api.nextReportNumber(type, data.examinationDate).then(r => setData(d => ({ ...d, reportNumber: r.reportNumber }))).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, data.examinationDate, reportId]);

  const applyPatch = async (field: string, value: string) => {
    dataRef.current = { ...dataRef.current, [field]: value };
    setData(d => ({ ...d, [field]: value }));
    if (reportId) await api.updateReport(reportId, { data: dataRef.current }).catch(() => {});
  };
  const [prefillInfo, setPrefillInfo] = useState<{ source: string | null; job: string | null; warnings: string[] } | null>(null);
  const [pending, setPending] = useState<{ id: string; file: File; url: string; note: string }[]>([]);
  const [markup, setMarkup] = useState<string | null>(null);
  const [polishing, setPolishing] = useState<string | null>(null);

  const isRail = type === 'UT' && data.utVariant === 'rail';
  const isCI = type === 'CI', isTPI = type === 'TPI', isNew = isCI || isTPI;
  const typeTitle = ({ CI: 'Coating Inspection', TPI: 'Third Party Inspection' } as Record<string, string>)[type] || type;
  const steps = isRail ? STEPS.RAIL : (STEPS[type] ?? STEPS.MT);
  const currentStep = steps[step];

  // Load jobs, clients, and edit data
  useEffect(() => {
    Promise.all([api.getJobs(), api.getClients()]).then(([j, c]) => {
      setJobs(j);
      setClients(c);
      if (!editId) {
        api.prefill(preselectedType, preselectedJobId || undefined, startRail ? 'rail' : undefined).then(p => {
          setData(d => ({ ...d, ...Object.fromEntries(Object.entries(p.data).filter(([, v]) => v !== '' && v !== undefined)), examinationDate: d.examinationDate }));
          setPrefillInfo({ source: p.source, job: p.jobTitle, warnings: p.equipmentWarnings });
        }).catch(() => {});
      }
    });
    startSyncEngine();
    const hydratePhotos = async (id: string) => {
      const ph = await photosFor(id);
      const urls: Record<string, string> = {};
      ph.filter(x => x.rowPhoto).forEach(x => { urls[x.id] = URL.createObjectURL(new File([x.blob], x.name, { type: x.mime })); });
      setRowUrls(u => ({ ...u, ...urls }));
      setPending(ph.filter(x => !x.rowPhoto).map(x => { const f = new File([x.blob], x.name, { type: x.mime }); return { id: x.id, file: f, url: URL.createObjectURL(f), note: x.note }; }));
    };
    (async () => {
      if (localParam) {
        const d = await idbGet<LocalDraft>('drafts', localParam);
        if (d) {
          setData(prev => ({ ...prev, ...d.data })); setType(d.type); setReportId(d.serverId || null); setTechSignature(d.technicianSignature || null);
          jobIdRef.current = d.jobId || null; await hydratePhotos(localParam);
          if (d.serverId) api.getReport(d.serverId).then(r => { setAuthorId(r.createdBy); if (r.attachments) setAttachments(r.attachments.map((a: any) => ({ ...a, caption: a.caption || '' }))); }).catch(() => {});
        }
        return;
      }
      if (editId) {
        try {
          const r = await api.getReport(editId);
          setAuthorId(r.createdBy);
          if (r.data) setData(d => ({ ...d, ...r.data, conclusionAuto: r.data.conclusionAuto === true, reportNumber: r.reportNumber || r.data.reportNumber || '' }));
          if (r.type) setType(r.type);
          if (r.technicianSignature) setTechSignature(r.technicianSignature);
          if (r.attachments) setAttachments(r.attachments.map((a: any) => ({ ...a, caption: a.caption || '' })));
          jobIdRef.current = r.jobId;
        } catch { showToast('Failed to load report', 'error'); }
        // unsynced changes made on this device win over the server copy
        const local = (await allDrafts(user?.id)).find(d => d.serverId === editId);
        if (local) {
          setLocalId(local.localId); jobIdRef.current = local.jobId || jobIdRef.current;
          if (local.dirty) { setData(prev => ({ ...prev, ...local.data })); if (local.technicianSignature) setTechSignature(local.technicianSignature); }
          await hydratePhotos(local.localId);
        }
      }
    })();
  }, []);

  const set = useCallback((key: string) => (value: string) => {
    setData(d => ({ ...d, [key]: value }));
  }, []);

  const handleJobChange = useCallback((jobNumber: string, job: Job | undefined) => {
    setData(d => ({ ...d, jobNumber, location: job?.location || d.location, project: job?.project || d.project }));
    if (job) api.prefill(type, job.id, dataRef.current.utVariant === 'rail' ? 'rail' : undefined).then(p => {
      const j = p.data;
      setData(d => ({ ...d, client: j.client || d.client, location: j.location || d.location, project: j.project || d.project, clientPO: j.clientPO || d.clientPO,
        scopeOfWork: d.scopeOfWork || j.scopeOfWork || '' }));
      setPrefillInfo(i => ({ source: i?.source ?? null, job: p.jobTitle, warnings: p.equipmentWarnings }));
    }).catch(() => {});
  }, [type]);

  const handleClientAdded = useCallback((c: Client) => {
    setClients(prev => [...prev, c]);
  }, []);

  // Row operations — stable, never recreated
  const updateRow = useCallback((rowsKey: string, idx: number, key: string, val: string) => {
    setData(d => {
      const rows = [...(d[rowsKey] as Record<string, string>[])];
      rows[idx] = { ...rows[idx], [key]: val };
      return { ...d, [rowsKey]: rows };
    });
  }, []);

  const addRow = useCallback((rowsKey: string, blank: Record<string, string>) => {
    setData(d => ({ ...d, [rowsKey]: [...(d[rowsKey] as Record<string, string>[]), blank] }));
  }, []);

  const removeRow = useCallback((rowsKey: string, idx: number) => {
    setData(d => ({ ...d, [rowsKey]: (d[rowsKey] as Record<string, string>[]).filter((_, i) => i !== idx) }));
  }, []);

  const selectedJob = jobs.find(j => j.jobNumber === data.jobNumber);
  const isTimesheetJob = !!(selectedJob || jobIdRef.current);
  /** Save the report on this device first, then go to the timesheet for this job and day. */
  const openTimesheet = async () => {
    try {
      await persistLocal(); if (navigator.onLine && jobIdRef.current) await syncDraft(localId).catch(() => {});
      const jobId = selectedJob?.id || jobIdRef.current!;
      const sheet = await api.createTimesheet(jobId, data.examinationDate || new Date().toISOString().slice(0, 10));
      navigate(`/timesheets/${sheet.id}`);
    } catch (e: unknown) { showToast(e instanceof Error ? e.message : 'Could not open the timesheet', 'error'); }
  };

  // ── Everything is written to this device first; the sync engine sends it to the server when there is a connection ──
  const persistLocal = async (extra: Partial<LocalDraft> = {}) => {
    const job = jobs.find(j => j.jobNumber === data.jobNumber);
    if (job) jobIdRef.current = job.id;
    return saveDraftLocal({
      localId,
      serverId: reportId,
      userId: user!.id,
      type,
      jobId: jobIdRef.current,
      jobNumber: data.jobNumber,
      data: dataRef.current,
      technicianSignature: techSignature,
      ...extra,
    });
  };

  const refreshFromServer = async (serverId: string) => {
    try {
      const r = await api.getReport(serverId);
      setAttachments((r.attachments || []).map((a: any) => ({ ...a, caption: a.caption || '' })));
      setData(d => ({ ...d, reportNumber: r.reportNumber || d.reportNumber }));
    } catch { /* offline: keep what is on screen */ }
    const left = new Set((await photosFor(localId)).map(p => p.id));
    setPending(list => { list.filter(p => !left.has(p.id)).forEach(p => URL.revokeObjectURL(p.url)); return list.filter(p => left.has(p.id)); });
  };

  // Autosave: after a short pause, save on the device and, if online, send to the server
  const hasContent = !!(data.jobNumber || data.client || ['weldRows', 'tmlRows', 'vtRows', 'railRows', 'dftRows', 'profileRows', 'envRows', 'coatRows', 'tpiRows', 'tpiDocs'].some(k => (data[k] || []).some((r: any) => Object.values(r).some(v => String(v ?? '').trim()))));
  const dataKey = JSON.stringify(data);
  useEffect(() => {
    if (baselinePending.current) { baseline.current = dataKey + String(!!techSignature); baselinePending.current = false; return; }
    if (!hasContent || (baseline.current !== null && baseline.current === dataKey + String(!!techSignature))) return;
    const t = setTimeout(async () => {
      await persistLocal();
      if (navigator.onLine && jobIdRef.current) {
        const r = await syncDraft(localId);
        if (r.status === 'synced' && r.serverId) { setReportId(r.serverId); baseline.current = null; }
      }
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey, type, techSignature]);
  useEffect(() => onSynced((id, serverId) => { if (id === localId && serverId) { setReportId(serverId); refreshFromServer(serverId); } }), [localId]); // eslint-disable-line

  const ensureReport = async (): Promise<string> => {
    await persistLocal();
    const r = await syncDraft(localId);
    if (r.status === 'synced' && r.serverId) { setReportId(r.serverId); await refreshFromServer(r.serverId); return r.serverId; }
    if (r.status === 'offline') throw new Error('You are offline. Your work is saved on this device and will sync by itself.');
    if (r.status === 'needs-job') throw new Error('Please select a job first');
    throw new Error(r.message || 'Could not save');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await persistLocal();
      const r = await syncDraft(localId);
      if (r.status === 'synced' && r.serverId) { setReportId(r.serverId); await refreshFromServer(r.serverId); showToast('Draft saved'); }
      else if (r.status === 'offline') showToast('Saved on this device. It will sync when you are back online.', 'info');
      else if (r.status === 'needs-job') showToast('Saved on this device. Choose a job so it can be sent to the server.', 'info');
      else showToast(r.message || 'Could not save', 'error');
    } catch (err: unknown) { showToast(err instanceof Error ? err.message : 'Save failed', 'error'); }
    setSaving(false);
  };

  const handleSubmit = async () => {
    setShowSubmitWarning(false);
    const hasSig = techSignature || (Array.isArray(data.authorSignatures) && data.authorSignatures.length > 0);
    if (!hasSig) {
      showToast('Please sign the report first.', 'error');
      setStep(steps.findIndex(s => s.id === 'signoff'));
      return;
    }
    setSaving(true);
    try {
      await persistLocal({ technicianSignature: techSignature, signatureChanged: true, wantSubmit: true });
      const r = await syncDraft(localId);
      if (r.status === 'synced' && r.submitted) { showToast('Report submitted for approval'); navigate(`/reports/${r.serverId}`); }
      else if (r.status === 'offline' || r.status === 'needs-job') { showToast('Saved on this device. It will be submitted automatically when you are back online.', 'info'); navigate('/reports'); }
      else showToast(r.message || 'Could not submit', 'error');
    } catch (err: unknown) { showToast(err instanceof Error ? err.message : 'Submit failed', 'error'); }
    setSaving(false);
  };

  // ── photos: compressed, stored on the device at once, uploaded when online ──
  const addPhotos = async (files: File[]) => {
    const added: typeof pending = [];
    for (const f of files.filter(x => x.type.startsWith('image/'))) {
      const small = await compressImage(f);
      const id = newId();
      await idbSet('photos', id, { id, localId, blob: small, name: small.name, mime: small.type, note: '', addedAt: Date.now() });
      added.push({ id, file: small, url: URL.createObjectURL(small), note: '' });
    }
    if (added.length) { setPending(p => [...p, ...added]); await persistLocal(); }
  };
  const setNote = async (id: string, note: string) => {
    setPending(list => list.map(x => (x.id === id ? { ...x, note } : x)));
    const rec = await idbGet('photos', id); if (rec) await idbSet('photos', id, { ...rec, note });
  };
  const replacePhoto = async (id: string, f: File) => {
    const rec = await idbGet('photos', id); if (rec) await idbSet('photos', id, { ...rec, blob: f, name: f.name, mime: f.type });
    setPending(list => list.map(x => { if (x.id !== id) return x; URL.revokeObjectURL(x.url); return { ...x, file: f, url: URL.createObjectURL(f) }; }));
  };
  const removePending = async (id: string) => { await idbDel('photos', id); setPending(list => { list.filter(x => x.id === id).forEach(x => URL.revokeObjectURL(x.url)); return list.filter(x => x.id !== id); }); };

  // ── Rail UT: one photo per result row ──
  const [rowUrls, setRowUrls] = useState<Record<string, string>>({});
  const [markupRow, setMarkupRow] = useState<{ index: number; file: File } | null>(null);
  const railRows: RailRow[] = data.railRows || [];
  const railRefs = new Set(railRows.map(r => r.photoRef).filter(Boolean));
  const railPhotoUrl = (ref: string) => rowUrls[ref] || attachments.find(a => a.clientRef === ref)?.url;
  const setRailRows = (rows: RailRow[]) => setData(d => ({ ...d, railRows: rows }));
  const setRowPhoto = async (index: number, file: File) => {
    const small = await compressImage(file);
    const old = railRows[index]?.photoRef;
    if (old) {
      await idbDel('photos', old);
      const up = attachments.find(a => a.clientRef === old);
      if (up) handleDeleteAttachment(up.id);
    }
    const id = newId();
    await idbSet('photos', id, { id, localId, blob: small, name: small.name, mime: small.type, note: '', rowPhoto: true, addedAt: Date.now() });
    setRowUrls(u => ({ ...u, [id]: URL.createObjectURL(small) }));
    setData(d => ({ ...d, railRows: (d.railRows || []).map((r: RailRow, i: number) => (i === index ? { ...r, photoRef: id } : r)) }));
    await persistLocal();
  };
  const openRowMarkup = async (index: number) => {
    const ref = railRows[index]?.photoRef; if (!ref) return;
    const rec = await idbGet('photos', ref);
    try {
      if (rec) setMarkupRow({ index, file: new File([rec.blob], rec.name, { type: rec.mime }) });
      else { const url = railPhotoUrl(ref); if (!url) return; const b = await (await fetch(url)).blob(); setMarkupRow({ index, file: new File([b], 'photo.jpg', { type: b.type || 'image/jpeg' }) }); }
    } catch { showToast('Could not open the photo. Try again when you are online.', 'error'); }
  };
  const chooseType = (t: string) => {
    if (t === 'RAIL') {
      setType('UT');
      setData(d => ({ ...d, utVariant: 'rail', calBlocks: d.calBlocks?.length ? d.calBlocks : RAIL_CAL_DEFAULTS.map(b => ({ ...b })), probeRows: d.probeRows?.length ? d.probeRows : RAIL_PROBE_DEFAULTS.map(p => ({ ...p })) }));
      api.prefill('UT', jobIdRef.current || undefined, 'rail').then(p => setData(d => {
        const next = { ...d };
        for (const [k, v] of Object.entries(p.data)) {
          const have = d[k];
          const empty = have === undefined || have === '' || (Array.isArray(have) && have.length === 0);
          const valid = v !== '' && v !== undefined && !(Array.isArray(v) && v.length === 0);
          if (valid && empty) next[k] = v;
        }
        if (Array.isArray(p.data.probeRows) && p.data.probeRows.length) next.probeRows = p.data.probeRows;
        if (Array.isArray(p.data.calBlocks) && p.data.calBlocks.length) next.calBlocks = p.data.calBlocks;
        return next;
      })).catch(() => {});
    } else { setType(t); setData(d => ({ ...d, utVariant: '' })); }
    setStep(0);
  };

  const handleUploadPending = async () => {
    setUploadingFiles(true);
    try {
      await persistLocal();
      const r = await syncDraft(localId);
      if (r.status === 'synced' && r.serverId) { setReportId(r.serverId); await refreshFromServer(r.serverId); showToast('Photos uploaded'); }
      else if (r.status === 'offline') showToast('Photos are saved on this device. They will upload when you are back online.', 'info');
      else if (r.status === 'needs-job') showToast('Photos are saved on this device. Choose a job so they can be uploaded.', 'info');
      else showToast(r.message || 'Upload failed', 'error');
    } catch (err: unknown) { showToast(err instanceof Error ? err.message : 'Upload failed', 'error'); }
    setUploadingFiles(false);
  };

  const handleDeleteAttachment = useCallback(async (id: string) => {
    if (!reportId) return;
    try {
      await api.deleteAttachment(reportId, id);
      setAttachments(a => a.filter(x => x.id !== id));
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  }, [reportId]);

  const handleCaption = useCallback(async (id: string, caption: string) => {
    if (!reportId) return;
    try {
      await api.updateCaption(reportId, id, caption);
      setAttachments(a => a.map(x => x.id === id ? { ...x, caption } : x));
    } catch { /* caption save is non-critical */ }
  }, [reportId]);

  // ── Stable row updaters per table ──────────────────────────────────────────
  const weldUpdate = useCallback((i: number, k: string, v: string) => updateRow('weldRows', i, k, v), [updateRow]);
  const weldAdd    = useCallback(() => addRow('weldRows', { itemNo: '', drawingIso: '', size: '', weldId: '', welderId: '', material: '', acceptReject: '', comments: '' }), [addRow]);
  const addRange = useCallback((rowsKey: string, idKey: string, blank: Record<string, string>, ids: string[], result: string) => {
    setData(d => {
      const keep = ((d[rowsKey] || []) as Record<string, string>[]).filter(r => Object.values(r).some(v => String(v ?? '').trim()));
      return { ...d, [rowsKey]: [...keep, ...ids.map(id => ({ ...blank, [idKey]: id, acceptReject: result }))] };
    });
  }, []);
  const weldRange = useCallback((ids: string[], result: string) => addRange('weldRows', 'weldId', { itemNo: '', drawingIso: '', size: '', weldId: '', welderId: '', material: '', acceptReject: '', comments: '' }, ids, result), [addRange]);
  const vtRange = useCallback((ids: string[], result: string) => addRange('vtRows', 'weldId', { itemNo: '', weldId: '', jointType: '', size: '', material: '', defectType: '', acceptReject: '', comments: '' }, ids, result), [addRange]);
  const weldRemove = useCallback((i: number) => removeRow('weldRows', i), [removeRow]);

  const tmlUpdate  = useCallback((i: number, k: string, v: string) => updateRow('tmlRows', i, k, v), [updateRow]);
  const tmlAdd     = useCallback(() => addRow('tmlRows', { tmlId: '', location: '', reading1: '', reading2: '', reading3: '', minReading: '', nominalThk: '', acceptReject: '', comments: '' }), [addRow]);
  const tmlRemove  = useCallback((i: number) => removeRow('tmlRows', i), [removeRow]);

  const vtUpdate   = useCallback((i: number, k: string, v: string) => updateRow('vtRows', i, k, v), [updateRow]);
  const vtAdd      = useCallback(() => addRow('vtRows', { itemNo: '', weldId: '', jointType: '', size: '', material: '', defectType: '', acceptReject: '', comments: '' }), [addRow]);
  const vtRemove   = useCallback((i: number) => removeRow('vtRows', i), [removeRow]);

  // ── Digital signature sync ──────────────────────────────────────────────────
  const authorSignatures: DigitalSignatureData[] = Array.isArray(data.authorSignatures) && data.authorSignatures.length > 0
    ? data.authorSignatures
    : techSignature
      ? [{
          id: 'tech-primary',
          signerName: data.technicianName || user?.name || '',
          signerRole: [data.technicianCert, data.technicianReg && `Reg. ${data.technicianReg}`].filter(Boolean).join(' · ') || user?.certLevel || 'NDT Technician',
          signerEmail: user?.email || '',
          signerPhone: '',
          organization: 'Vingrity NDT & Technical Inc.',
          statement: 'I am the author of this report and certify that the examination results and data are accurate.',
          signatureDataUrl: techSignature,
          signatureType: 'drawn',
          timestamp: new Date().toISOString(),
        }]
      : [];

  const handleSignaturesChange = useCallback((sigs: DigitalSignatureData[]) => {
    const primarySig = sigs[0]?.signatureDataUrl || null;
    setTechSignature(primarySig);
    dataRef.current = {
      ...dataRef.current,
      authorSignatures: sigs,
      technicianName: sigs[0]?.signerName || dataRef.current.technicianName,
    };
    setData(d => ({
      ...d,
      authorSignatures: sigs,
      technicianName: sigs[0]?.signerName || d.technicianName,
    }));
    persistLocal({ technicianSignature: primarySig, signatureChanged: true });
  }, []);

  // ── Render step content ────────────────────────────────────────────────────
  const previewData = {
    ...data,
    authorSignatures: authorSignatures.length > 0
      ? authorSignatures
      : (techSignature ? [{ signatureDataUrl: techSignature, signerName: data.technicianName, timestamp: new Date().toISOString() }] : []),
  };

  const previewAttachments = [
    ...attachments,
    ...pending.map(p => ({ id: p.id, url: p.url, mimetype: 'image/jpeg', caption: p.note, clientRef: p.id })),
    ...Object.entries(rowUrls).filter(([ref]) => !attachments.some(a => a.clientRef === ref)).map(([ref, url]) => ({ id: ref, url, mimetype: 'image/jpeg', caption: '', clientRef: ref })),
  ];

  const renderStep = () => {
    switch (currentStep?.id) {
      case 'job_info': return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <JobCombo jobs={jobs} value={data.jobNumber} onChange={handleJobChange} />
          <ClientCombo clients={clients} value={data.client} onChange={set('client')} onClientAdded={handleClientAdded} />
          <WField label="Client PO" value={data.clientPO} onChange={e => set('clientPO')(e.target.value)} placeholder="PO-12345" />
          <WField label={isNew ? 'Inspection Date' : 'Examination Date'} value={data.examinationDate} onChange={e => set('examinationDate')(e.target.value)} type="date" required />
          <WField label="Location" value={data.location} onChange={e => set('location')(e.target.value)} placeholder="Site name / address" span />
          <WField label="Project Name" value={data.project} onChange={e => set('project')(e.target.value)} placeholder="Project description" span />
          {!isTPI && <>
          <LibraryField label={isCI ? 'Coating Specification' : 'Client Specification'} kind="client_spec" value={data.clientSpec} onChange={set('clientSpec')} clientId={clientId} multi placeholder="Choose from the list or type" />
          <WField label="VIN Doc Number" value={data.vinDocNumber} onChange={e => set('vinDocNumber')(e.target.value)} placeholder="Auto-assigned on save" />
          <LibraryField label={isTPI ? 'ITP / Inspection Plan' : 'Procedure'} kind="procedure" value={data.vinProcedure} onChange={set('vinProcedure')} method={type} onPick={it => { set('vinProcedureRev')(it.revision || ''); }} placeholder="Choose a procedure or type your own" />
          <WField label={isTPI ? 'ITP Rev.' : 'Procedure Rev.'} value={data.vinProcedureRev} onChange={e => set('vinProcedureRev')(e.target.value)} />
          <WField label="Drawing Number" value={data.drawingNumber} onChange={e => set('drawingNumber')(e.target.value)} />
          <div />
          <LibraryField label={isCI ? 'Inspection Standard(s)' : isTPI ? 'Code / Standard' : 'Examination Standard'} kind="examination_std" value={data.examinationStd} onChange={set('examinationStd')} method={type} multi placeholder="Choose from the list or type" />
          <LibraryField label={isCI ? 'Acceptance / Cleanliness Standard' : isTPI ? 'Acceptance Criteria' : 'Acceptance Standard'} kind="acceptance_std" value={data.acceptanceStd} onChange={set('acceptanceStd')} method={type} multi placeholder="Choose from the list or type" />
          <WTextarea label={isCI ? 'Element / Grid' : 'Examined Item(s)'} value={data.examinedItems} onChange={e => set('examinedItems')(e.target.value)} placeholder={isCI ? 'e.g. Test areas, sanding / profile trials on galvanized steel' : 'Describe the items being examined...'} span />
          </>}
          {isCI && <WTextarea label="Scope of Work" value={data.scopeOfWork} onChange={e => set('scopeOfWork')(e.target.value)} rows={3} span aiKind="scope" aiContext={aiCtxScope} onText={set('scopeOfWork')} />}
        </div>
      );

      case 'probes': return (
        <div className="space-y-4">
          <p className="text-[15px]" style={{ color: 'var(--text-secondary)' }}>Record each probe used and how it was set up. This table is printed in the report before the results.</p>
          <ProbeRowsEditor rows={data.probeRows || []} onChange={rows => setData(d => ({ ...d, probeRows: rows }))} />
        </div>
      );

      case 'results_rail': return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2 space-y-3">
            <p className="text-[15px]" style={{ color: 'var(--text-secondary)' }}>Add each weld, take its photo, and choose Accept or Reject. The photo is saved on this phone straight away and uploads when you have a connection.</p>
            <RailResultsEditor rows={railRows} onChange={setRailRows} photoUrl={railPhotoUrl} onPhoto={setRowPhoto} onMarkup={openRowMarkup}
              defaultInitials={initialsOf(data.technicianName || user?.name)} defaultDate={data.examinationDate || new Date().toISOString().slice(0, 10)} />
            {markupRow && <PhotoEditor file={markupRow.file} onCancel={() => setMarkupRow(null)} onSave={f => { setRowPhoto(markupRow.index, f); setMarkupRow(null); }} />}
          </div>
          <ResultsSummary data={data} aiCtx={aiCtxConclusion} onText={t => updateSummary(t)} onWrite={writeSummary} setMeets={set('meetsCodeReqs')} />
        </div>
      );

      case 'equipment': return type === 'UT' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SDiv label="Ultrasonic Equipment" />
          <WField label="Instrument Manufacturer" value={data.equipMfr} onChange={e => set('equipMfr')(e.target.value)} />
          <WField label="Model" value={data.equipModel} onChange={e => set('equipModel')(e.target.value)} />
          <WField label="Serial Number" value={data.equipSN} onChange={e => set('equipSN')(e.target.value)} />
          <WField label="Instrument Calibration Due" type="date" value={data.equipCalDue} onChange={e => set('equipCalDue')(e.target.value)} />
          <WField label="Cable Type" value={data.cableType} onChange={e => set('cableType')(e.target.value)} placeholder="e.g. Coaxial" />
          <WField label="Cable Length" value={data.cableLength} onChange={e => set('cableLength')(e.target.value)} placeholder="e.g. 5 ft" />
          {!isRail && <>
            <WField label="Probe Type" list="probe-type-list" value={data.probeType} onChange={e => set('probeType')(e.target.value)} placeholder="Pick or type" />
            <datalist id="probe-type-list">{['Single Crystal','Dual Crystal','Angle Beam','TRL','Phased Array'].map(t => <option key={t} value={t} />)}</datalist>
            <WField label="Probe Frequency" value={data.probeFreq} onChange={e => set('probeFreq')(e.target.value)} placeholder="e.g. 5 MHz" />
            <WField label="Probe S/N" value={data.probeSN} onChange={e => set('probeSN')(e.target.value)} />
          </>}
          <SDiv label="Couplant" />
          <WField label="Couplant Name" list="couplant-list" value={data.couplingAgent} onChange={e => set('couplingAgent')(e.target.value)} placeholder="e.g. Echo pure" />
          <datalist id="couplant-list">{['Echo pure','Ultragel II','Glycerin','Water','Gel','Oil'].map(t => <option key={t} value={t} />)}</datalist>
          <WField label="Couplant Manufacturer" value={data.couplantMfr} onChange={e => set('couplantMfr')(e.target.value)} />
          <WField label="Couplant Batch / Lot" value={data.couplantBatch} onChange={e => set('couplantBatch')(e.target.value)} />
          <SDiv label="Calibration Blocks" />
          <div className="sm:col-span-2"><CalBlocksEditor rows={data.calBlocks || []} onChange={rows => setData(d => ({ ...d, calBlocks: rows }))} /></div>
          <SDiv label="Test Surface" />
          <WField label="Test Surface Condition" value={data.surfaceCondition} onChange={e => set('surfaceCondition')(e.target.value)} placeholder="e.g. As welded" />
          <WField label="Test Surface Temperature" value={data.testSurfaceTemp} onChange={e => set('testSurfaceTemp')(e.target.value)} placeholder="e.g. 10°C to 15°C" />
          <WField label="Material Spec." value={data.materialSpec} onChange={e => set('materialSpec')(e.target.value)} />
          <WField label="Nominal Thickness (mm)" value={data.thickness} onChange={e => set('thickness')(e.target.value)} />
          {!isRail && <>
            <SDiv label="Probe and Technique Details (optional)" />
            <div className="sm:col-span-2"><ProbeRowsEditor rows={data.probeRows || []} onChange={rows => setData(d => ({ ...d, probeRows: rows }))} /></div>
          </>}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SDiv label="UV / Black Light" />
          <WField label="Manufacturer" value={data.uvLightMfr} onChange={e => set('uvLightMfr')(e.target.value)} />
          <WField label="Model" value={data.uvLightModel} onChange={e => set('uvLightModel')(e.target.value)} />
          <WField label="Serial Number" value={data.uvLightSN} onChange={e => set('uvLightSN')(e.target.value)} />
          <WField label="Calibration Due" value={data.uvLightCalDue} onChange={e => set('uvLightCalDue')(e.target.value)} type="date" />
          <SDiv label="Light Meter" />
          <WField label="Manufacturer" value={data.lightMtrMfr} onChange={e => set('lightMtrMfr')(e.target.value)} />
          <WField label="Model" value={data.lightMtrModel} onChange={e => set('lightMtrModel')(e.target.value)} />
          <WField label="Serial Number" value={data.lightMtrSN} onChange={e => set('lightMtrSN')(e.target.value)} />
          <WField label="Calibration Due" value={data.lightMtrCalDue} onChange={e => set('lightMtrCalDue')(e.target.value)} type="date" />
          <SDiv label="Magnetizing Equipment" />
          <WSelect label="Equipment" value={data.magnetizingEquip} onChange={e => set('magnetizingEquip')(e.target.value)} options={['EM Yoke','Perm. Magnet','Prod','Coil']} />
          <WField label="Model" value={data.magnetizingModel} onChange={e => set('magnetizingModel')(e.target.value)} />
          <WField label="Serial Number" value={data.magnetizingSN} onChange={e => set('magnetizingSN')(e.target.value)} />
          <WSelect label="Technique" value={data.technique} onChange={e => set('technique')(e.target.value)} options={['Continuous','Residual']} />
          <WSelect label="Current" value={data.current} onChange={e => set('current')(e.target.value)} options={['AC','DC','HWDC','FWDC']} />
          <SDiv label="Light Readings" />
          <WField label="Black Light Before (µW/CM²)" value={data.blackLightBefore} onChange={e => set('blackLightBefore')(e.target.value)} />
          <WField label="White Light / Background (fc)" value={data.whiteLightBg} onChange={e => set('whiteLightBg')(e.target.value)} />
          <WField label="Black Light After (µW/CM²)" value={data.blackLightAfter} onChange={e => set('blackLightAfter')(e.target.value)} />
          <WSelect label="Lift Test Verified" value={data.liftTestVerified} onChange={e => set('liftTestVerified')(e.target.value)} options={['Yes','No']} />
          <WField label="Cal. Weight S/N" value={data.calWeightSN} onChange={e => set('calWeightSN')(e.target.value)} />
          <WField label="Calibration Weight" value={data.calWeight} onChange={e => set('calWeight')(e.target.value)} />
          <WSelect label="Demagnetize Required?" value={data.demagnetizeReq} onChange={e => set('demagnetizeReq')(e.target.value)} options={['Yes','No','N/A']} />
          <WField label="Tnom (mm)" value={data.tnom} onChange={e => set('tnom')(e.target.value)} />
        </div>
      );

      case 'surface': return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <WSelect label="Surface Preparation" value={data.surfacePrep} onChange={e => set('surfacePrep')(e.target.value)} options={['As welded','Ground','Brushed','Blasted','Machined']} />
          <WField label="Surface Temperature (°C)" value={data.surfaceTemp} onChange={e => set('surfaceTemp')(e.target.value)} />
          <WField label="Surface Contaminants" value={data.surfaceContaminants} onChange={e => set('surfaceContaminants')(e.target.value)} span />
          <WTextarea label="Surface Prep Comments" value={data.surfacePrepComments} onChange={e => set('surfacePrepComments')(e.target.value)} span />
        </div>
      );

      case 'method': return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SDiv label="Penetrant Method" />
          <WSelect label="Method" value={data.method} onChange={e => set('method')(e.target.value)} options={['Type I - Fluorescent','Type II - Visible','Type III - Dual']} />
          <WField label="Method Type" value={data.methodType} onChange={e => set('methodType')(e.target.value)} />
          <WField label="Family Brand" value={data.familyBrand} onChange={e => set('familyBrand')(e.target.value)} />
          <WSelect label="Developer Type" value={data.developerType} onChange={e => set('developerType')(e.target.value)} options={['Form a - Dry Powder','Form b - Wet (Aqueous)','Form c - Wet (Non-Aqueous)','Form d - Plastic Film']} />
          <WField label="Penetrant No." value={data.penetrantNo} onChange={e => set('penetrantNo')(e.target.value)} />
          <WField label="Developer No." value={data.developerNo} onChange={e => set('developerNo')(e.target.value)} />
          <WField label="Penetrant Remover No." value={data.penetrantRemoverNo} onChange={e => set('penetrantRemoverNo')(e.target.value)} />
          <WField label="Solvent" value={data.solvent} onChange={e => set('solvent')(e.target.value)} />
          <WField label="Cleaning Product" value={data.cleaningProduct} onChange={e => set('cleaningProduct')(e.target.value)} />
          <WField label="Cleaning Details" value={data.cleaningDetails} onChange={e => set('cleaningDetails')(e.target.value)} />
          <SDiv label="Light Equipment" />
          <WField label="White Light Equipment" value={data.whiteLightEquip} onChange={e => set('whiteLightEquip')(e.target.value)} />
          <WField label="White Light S/N" value={data.whiteLightSN} onChange={e => set('whiteLightSN')(e.target.value)} />
          <WSelect label=">100fc at Surface?" value={data.isOver100fc} onChange={e => set('isOver100fc')(e.target.value)} options={['Yes','No']} />
          <WField label="Black Light Equipment" value={data.blackLightEquip} onChange={e => set('blackLightEquip')(e.target.value)} />
          <WField label="Black Light S/N" value={data.blackLightSN} onChange={e => set('blackLightSN')(e.target.value)} />
          <WSelect label="Output >1000µW/cm²?" value={data.outputOver1000} onChange={e => set('outputOver1000')(e.target.value)} options={['Yes','No']} />
          <WField label="Ambient Light (fc)" value={data.ambientLight} onChange={e => set('ambientLight')(e.target.value)} />
          <WSelect label="<2fc for Fluorescent?" value={data.lessThan2fc} onChange={e => set('lessThan2fc')(e.target.value)} options={['Yes','No']} />
        </div>
      );

      case 'test_medium': return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <WSelect label="Test Medium Type" value={data.testMediumType} onChange={e => set('testMediumType')(e.target.value)} options={['Dry Powder','Wet Visible','Contrast Paint','Wet Flourescent']} />
          <WField label="Mfr / Batch No." value={data.testMediumMfr} onChange={e => set('testMediumMfr')(e.target.value)} />
          <WSelect label="Suspension" value={data.suspension} onChange={e => set('suspension')(e.target.value)} options={['Water','Oil','Other']} />
          <WField label="Colour" value={data.powderColour} onChange={e => set('powderColour')(e.target.value)} />
          <WField label="Material" value={data.material} onChange={e => set('material')(e.target.value)} />
          <WField label="Surface Condition" value={data.surfaceCondition} onChange={e => set('surfaceCondition')(e.target.value)} />
          <WTextarea label="Exam Limitations" value={data.examLimitations} onChange={e => set('examLimitations')(e.target.value)} span aiKind="limitations" aiContext={aiCtxScope} onText={set('examLimitations')} />
        </div>
      );

      case 'setup': return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <WField label="Lighting Equipment" value={data.lightingEquip} onChange={e => set('lightingEquip')(e.target.value)} />
          <WField label="Light Level (fc)" value={data.lightLevel} onChange={e => set('lightLevel')(e.target.value)} />
          <WField label="Surface Condition" value={data.surfaceCondition} onChange={e => set('surfaceCondition')(e.target.value)} />
          <WField label="VT Method" value={data.method} onChange={e => set('method')(e.target.value)} placeholder="Direct / Remote / Translucent" />
          <WField label="Examination Distance" value={data.examDistance} onChange={e => set('examDistance')(e.target.value)} />
          <WField label="Examination Angle" value={data.examAngle} onChange={e => set('examAngle')(e.target.value)} />
          <WSelect label="Vision Check Verified?" value={data.visionCheck} onChange={e => set('visionCheck')(e.target.value)} options={['Yes','No']} />
        </div>
      );

      case 'results': return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <WTextarea label="Scope of Work" value={data.scopeOfWork} onChange={e => set('scopeOfWork')(e.target.value)} rows={4} span aiKind="scope" aiContext={aiCtxScope} onText={set('scopeOfWork')} />
          {type === 'VT' ? (
            <ResultsTable rowsKey="vtRows"
              columns={[
                { key: 'itemNo', label: 'Item #', width: '50px' },
                { key: 'weldId', label: 'Weld ID', width: '80px' },
                { key: 'jointType', label: 'Joint Type', width: '90px' },
                { key: 'size', label: 'Size', width: '70px' },
                { key: 'material', label: 'Material', width: '90px' },
                { key: 'defectType', label: 'Defect / Finding', width: '110px' },
                { key: 'acceptReject', label: 'Accept/Reject', width: '100px' },
                { key: 'comments', label: 'Comments', width: '130px' },
              ]}
              rows={data.vtRows}
              onUpdateRow={vtUpdate} onAddRow={vtAdd} onAddRange={vtRange} onRemoveRow={vtRemove}
            />
          ) : (
            <ResultsTable rowsKey="weldRows"
              columns={[
                { key: 'itemNo', label: 'Item #', width: '50px' },
                { key: 'drawingIso', label: 'Drawing/ISO', width: '90px' },
                { key: 'size', label: 'Size/Thk', width: '70px' },
                { key: 'weldId', label: 'Weld ID', width: '80px' },
                { key: 'welderId', label: 'Welder ID', width: '80px' },
                { key: 'material', label: 'Material', width: '90px' },
                { key: 'acceptReject', label: 'Accept/Reject', width: '100px' },
                { key: 'comments', label: 'Comments', width: '130px' },
              ]}
              rows={data.weldRows}
              onUpdateRow={weldUpdate} onAddRow={weldAdd} onAddRange={weldRange} onRemoveRow={weldRemove}
            />
          )}
          <ResultsSummary data={data} aiCtx={aiCtxConclusion} onText={t => updateSummary(t)} onWrite={writeSummary} setMeets={set('meetsCodeReqs')} />
        </div>
      );

      case 'results_tml': return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <ResultsTable rowsKey="tmlRows"
            columns={[
              { key: 'tmlId', label: 'TML ID', width: '60px' },
              { key: 'location', label: 'Location', width: '100px' },
              { key: 'reading1', label: 'Reading 1', width: '80px' },
              { key: 'reading2', label: 'Reading 2', width: '80px' },
              { key: 'reading3', label: 'Reading 3', width: '80px' },
              { key: 'minReading', label: 'Min Reading', width: '90px' },
              { key: 'nominalThk', label: 'Nom. Thk', width: '80px' },
              { key: 'acceptReject', label: 'Accept/Reject', width: '100px' },
              { key: 'comments', label: 'Comments', width: '130px' },
            ]}
            rows={data.tmlRows}
            onUpdateRow={tmlUpdate} onAddRow={tmlAdd} onRemoveRow={tmlRemove}
          />
        </div>
      );

      case 'results_weld': return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <WTextarea label="Scope of Work" value={data.scopeOfWork} onChange={e => set('scopeOfWork')(e.target.value)} rows={4} span aiKind="scope" aiContext={aiCtxScope} onText={set('scopeOfWork')} />
          <ResultsTable rowsKey="weldRows"
            columns={[
              { key: 'itemNo', label: 'Item #', width: '50px' },
              { key: 'weldId', label: 'Weld ID', width: '80px' },
              { key: 'size', label: 'Size', width: '70px' },
              { key: 'material', label: 'Material', width: '90px' },
              { key: 'indication', label: 'Indication', width: '100px' },
              { key: 'acceptReject', label: 'Accept/Reject', width: '100px' },
              { key: 'comments', label: 'Comments', width: '150px' },
            ]}
            rows={data.weldRows}
            onUpdateRow={weldUpdate} onAddRow={weldAdd} onAddRange={weldRange} onRemoveRow={weldRemove}
          />
          <ResultsSummary data={data} aiCtx={aiCtxConclusion} onText={t => updateSummary(t)} onWrite={writeSummary} setMeets={set('meetsCodeReqs')} />
        </div>
      );

      case 'ci_env': return <div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><CiConditionsStep data={data} set={set} setData={setData} /></div>;
      case 'ci_prep': return <div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><CiPrepStep data={data} set={set} setData={setData} /></div>;
      case 'ci_system': return <div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><CiSystemStep data={data} set={set} setData={setData} /></div>;
      case 'ci_tests': return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <CiTestsStep data={data} set={set} setData={setData} />
          <ResultsSummary data={data} aiCtx={aiCtxConclusion} onText={t => updateSummary(t)} onWrite={writeSummary} setMeets={set('meetsCodeReqs')} meetsLabel="Meets specification?" title="7. Comments / deficiencies" textLabel="Comments and deficiencies" />
        </div>);
      case 'tpi_details': return <div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><TpiDetailsStep data={data} set={set} setData={setData} /></div>;
      case 'tpi_activities': return <div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><TpiActivitiesStep data={data} set={set} setData={setData} /></div>;
      case 'tpi_concerns': return <div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><TpiConcernsStep data={data} set={set} setData={setData} /></div>;
      case 'tpi_outcome': return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <ResultsSummary data={data} aiCtx={aiCtxConclusion} onText={t => updateSummary(t)} onWrite={writeSummary} setMeets={set('meetsCodeReqs')} meetsLabel="Meets contract requirements?" title="5.0 Conclusion" textLabel="Summary of the visit" />
          <TpiOutcomeStep data={{ ...data, jobId: selectedJob?.id || jobIdRef.current }} set={set} setData={setData} />
        </div>);

      case 'photos': return (
        <div className="space-y-5">
          <p className="text-[15px]" style={{ color: 'var(--text-secondary)' }}>
            Take photos at the job site, write a short note for each, and mark them up with arrows or shapes. Photos are saved on this phone right away and upload by themselves when you have a connection.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="btn-primary !min-h-[52px] cursor-pointer"><Camera size={19} />Take a photo
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { const f = Array.from(e.target.files || []); e.target.value = ''; addPhotos(f); }} /></label>
            <label className="btn-secondary !min-h-[52px] cursor-pointer"><ImagePlus size={19} />Choose from gallery
              <input type="file" accept="image/*" multiple className="hidden" onChange={e => { const f = Array.from(e.target.files || []); e.target.value = ''; addPhotos(f); }} /></label>
          </div>
          {pending.length > 0 && (
            <div className="space-y-3">
              <h3 className="section-title">{online ? 'Ready to upload' : 'Saved on this device'} ({pending.length})</h3>
              {pending.map(p => (
                <div key={p.id} className="flex flex-col sm:flex-row gap-4 p-3 rounded-lg border border-[#e2e7f1] bg-white">
                  <img src={p.url} alt="" className="w-full sm:w-52 h-44 sm:h-40 object-contain rounded-md bg-[#f4f7fc] flex-shrink-0" />
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center justify-between gap-2"><label className="label !mb-0">Note about this photo</label><MicButton onText={t => setNote(p.id, (p.note ? p.note + ' ' : '') + t)} /></div>
                    <textarea value={p.note} rows={3} className="input-field resize-y" placeholder="For example: Weld WE-05-169, linear indication in the web, 12 mm long" onChange={e => setNote(p.id, e.target.value)} />
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="btn-secondary btn-sm" onClick={() => setMarkup(p.id)}><Pencil size={14} />Mark up</button>
                      <button type="button" className="btn-secondary btn-sm" disabled={p.note.trim().length < 3 || polishing === p.id || !online} onClick={async () => {
                        setPolishing(p.id);
                        try { const r = await api.aiEnhance({ text: p.note, kind: 'description', context: { method: type, location: data.location, examinedItems: data.examinedItems } }); setNote(p.id, r.text); }
                        catch (e: unknown) { showToast(e instanceof Error ? e.message : 'AI assistant unavailable', 'error'); }
                        setPolishing(null);
                      }}>{polishing === p.id ? <Spinner size="sm" /> : <Sparkles size={14} />}Improve wording</button>
                      <button type="button" className="btn-ghost btn-sm !text-[#a7261b]" onClick={() => removePending(p.id)}>Remove</button>
                    </div>
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-3">
                {!online && <span className="inline-flex items-center gap-2 text-[14px] text-[#85540a]"><CloudOff size={16} />Offline. They will upload automatically later.</span>}
                <button type="button" className="btn-primary ml-auto" disabled={uploadingFiles || !online} onClick={handleUploadPending}>{uploadingFiles ? 'Uploading…' : `Upload ${pending.length} photo${pending.length > 1 ? 's' : ''} now`}</button>
              </div>
            </div>
          )}
          {markup && pending.find(p => p.id === markup) && (
            <PhotoEditor file={pending.find(p => p.id === markup)!.file} onCancel={() => setMarkup(null)} onSave={f => { replacePhoto(markup, f); setMarkup(null); }} />
          )}
          {attachments.filter(a => a.mimetype?.startsWith('image/') && !(a.clientRef && railRefs.has(a.clientRef))).length > 0 && (
            <div className="space-y-3">
              <h3 className="section-title">In this report</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {attachments.filter(a => a.mimetype?.startsWith('image/') && !(a.clientRef && railRefs.has(a.clientRef))).map(a => (
                  <PhotoItem key={a.id} att={a} onDelete={handleDeleteAttachment} onCaption={handleCaption} />
                ))}
              </div>
            </div>
          )}
        </div>
      );

      case 'signoff': return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SDiv label="Technician Information" />
          <WField label="Technician Name" value={data.technicianName} onChange={e => set('technicianName')(e.target.value)} required />
          <WSelect label="Certification Level" value={data.technicianCert} onChange={e => set('technicianCert')(e.target.value)} options={['Level I','Level II','Level III']} />
          <WField label="Registration / Cert. No." value={data.technicianReg} onChange={e => set('technicianReg')(e.target.value)} span />
          
          <SDiv label="Client Representative (Optional)" />
          <WField label="Client Rep Name" value={data.clientRepName} onChange={e => set('clientRepName')(e.target.value)} span />

          {isTimesheetJob && (
            <div className="sm:col-span-2 rounded-lg border border-[#cee7ff] bg-[#f2f8ff] p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3"><Clock size={18} className="text-[#0071fe] mt-0.5" /><div><div className="text-[15px] font-medium">Fill out your timesheet for this job</div><div className="text-[13.5px] text-[#3d4452]">Your time is kept on its own timesheet, separate from this report.</div></div></div>
              <button type="button" className="btn-secondary btn-sm" onClick={openTimesheet}>Open timesheet</button>
            </div>)}
          <SDiv label="Technician Digital Signature" />
          <div className="sm:col-span-2 space-y-3">
            {isAuthor ? (
              <>
                <DigitalSignatureBlock
                  signatures={authorSignatures}
                  onChange={handleSignaturesChange}
                  userName={data.technicianName || user?.name || ''}
                  userEmail={user?.email || ''}
                  userRole={[data.technicianCert, data.technicianReg && `Reg. ${data.technicianReg}`].filter(Boolean).join(' · ') || user?.certLevel || 'NDT Technician Level II'}
                  mode="author"
                  label="Technician Digital Signature"
                />
                <p className="text-[12.5px] text-[#667085] mt-1">
                  You sign your own work with your verified digital signature. When you submit, the report goes to a CWB supervisor, who verifies and adds their reviewer signature when approving.
                </p>
              </>
            ) : (
              <p className="text-[14.5px] rounded-lg p-3" style={{ background: '#f4f7fc', color: 'var(--text-secondary)' }}>
                Only the technician who wrote this report can add the technician signature.
              </p>
            )}
          </div>
        </div>
      );

      case 'preview': return (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Check the report below before submitting. Once submitted it cannot be edited unless a supervisor sends it back.
              {isAdmin && ' (Admin can edit after submission.)'}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={handleSave} disabled={saving} className="btn-secondary text-sm flex items-center gap-2">
                <Save size={14} /> Save Draft
              </button>
              <button type="button" onClick={() => setShowSubmitWarning(true)} disabled={saving} className="btn-primary text-sm flex items-center gap-2">
                {saving ? <Spinner size="sm" /> : <Send size={14} />} Submit Report
              </button>
            </div>
          </div>
          {reportId
            ? <ReviewPanel reportId={reportId} getData={() => dataRef.current} onApply={applyPatch} />
            : <div className="card flex flex-wrap items-center justify-between gap-3"><div><h3 className="section-title">Report review</h3><p className="text-[14px] text-[#6a7384]">Save the draft to check the report for missing information and wording problems.</p></div>
                <button type="button" className="btn-secondary" disabled={saving} onClick={handleSave}>Save draft and review</button></div>}
          <div className="overflow-auto max-h-[calc(100vh-350px)] rounded-lg p-3 flex justify-center"
            style={{ background: '#dfe4ee' }}>
            <ReportPreview type={type} data={previewData} attachments={previewAttachments} />
          </div>
        </div>
      );

      default: return null;
    }
  };

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <button type="button" onClick={() => navigate(-1)}
          className="p-2 rounded-xl btn-secondary flex-shrink-0">
          <ChevronLeft size={18} />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="page-title text-xl">{editId ? 'Edit' : 'New'} {typeTitle} Report</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {data.jobNumber ? `Job: ${data.jobNumber}` : 'Select a job to begin'}
          </p>
        </div>
        {/* Type selector */}
        <div className="flex gap-1 rounded-xl p-1 overflow-x-auto no-scrollbar max-w-full" style={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
          {(['MT','PT','UT','RAIL','VT','CI','TPI'] as const).map(t => {
            const active = t === 'RAIL' ? isRail : (type === t && !(t === 'UT' && isRail));
            return (
              <button key={t} type="button" onClick={() => chooseType(t)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap"
                style={{ background: active ? '#0071fe' : 'transparent', color: active ? '#fff' : 'var(--text-secondary)' }}>
                {t === 'RAIL' ? 'Rail UT' : t === 'CI' ? 'Coating' : t}
              </button>);
          })}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={handleSave} disabled={saving} className="btn-secondary text-sm flex items-center gap-2">
            {saving ? <Spinner size="sm" /> : <Save size={14} />}
            <span className="hidden sm:inline">Save</span>
          </button>
          <button type="button" onClick={() => setShowPreview(!showPreview)} className="btn-secondary text-sm flex items-center gap-2">
            {showPreview ? <EyeOff size={14} /> : <Eye size={14} />}
            <span className="hidden sm:inline">Preview</span>
          </button>
        </div>
      </div>

      {/* Step Progress — scrollable on mobile */}
      <div className="flex items-center gap-0 mb-6 overflow-x-auto no-scrollbar pb-1">
        {steps.map((s, i) => (
          <React.Fragment key={s.id}>
            <button type="button" onClick={() => setStep(i)}
              className="flex items-center gap-2 px-3 min-h-[40px] rounded-lg text-[14px] font-medium whitespace-nowrap transition-colors flex-shrink-0"
              style={{
                background: i === step ? '#0071fe' : i < step ? '#cee7ff' : 'transparent',
                color: i === step ? '#fff' : i < step ? '#004fb4' : 'var(--text-muted)',
              }}>
              {i < step ? <Check size={13} /> : <span className="w-[18px] h-[18px] rounded-full border border-current text-[11px] flex items-center justify-center">{i + 1}</span>}
              <span className="hidden sm:inline">{s.label}</span>
            </button>
            {i < steps.length - 1 && (
              <ChevronRight size={12} className="flex-shrink-0 mx-0.5" style={{ color: 'var(--text-muted)' }} />
            )}
          </React.Fragment>
        ))}
      </div>

      {/* Main layout — split on large screens */}
      <div className={cn('gap-6', showPreview ? 'grid xl:grid-cols-2' : '')}>
        {/* Form card */}
        <div className="card">
          <div className="flex items-center gap-2 mb-5">
            <h2 className="section-title">Step {step + 1} of {steps.length}: {currentStep?.label}</h2>
          </div>

          {data.reportNumber && <p className="text-[14px] mb-4" style={{ color: 'var(--text-muted)' }}>Report number <span style={{ color: 'var(--text-primary)' }}>{data.reportNumber}</span>{!reportId && ' (assigned when you save)'}</p>}
          {prefillInfo && step === 0 && (prefillInfo.job || prefillInfo.source) && (
            <div className="mb-5"><Notice tone="info" title="Details filled in for you">
              {[prefillInfo.job && `Job details from “${prefillInfo.job}”`, 'your name and certification', 'equipment from your register', prefillInfo.source === 'own' ? `your last ${type} report` : prefillInfo.source === 'team' ? `procedure and standards from a recent ${type} report` : null].filter(Boolean).join(', ')}. Please check them before continuing.
              {prefillInfo.warnings.length > 0 && <div className="mt-2 text-[#85540a]">Calibration expired: {prefillInfo.warnings.join('; ')}.</div>}
            </Notice></div>)}

          {renderStep()}

          {currentStep?.id !== 'preview' && (
            <div className="flex items-center justify-between mt-6 pt-4" style={{ borderTop: '1px solid var(--border)' }}>
              <button type="button" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}
                className="btn-secondary text-sm flex items-center gap-2 disabled:opacity-30">
                <ChevronLeft size={14} /> Prev
              </button>
              <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>{step + 1} / {steps.length}</span>
              <button type="button" onClick={() => setStep(Math.min(steps.length - 1, step + 1))}
                className="btn-primary text-sm flex items-center gap-2">
                Next <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>

        {/* Preview panel */}
        {showPreview && (
          <div className="card overflow-hidden hidden xl:block">
            <div className="flex items-center gap-2 mb-3">
              <Eye size={16} className="text-[#0071fe]" />
              <h2 className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>Live Preview</h2>
              <span className="ml-auto text-xs" style={{ color: 'var(--text-muted)' }}>Updates as you type</span>
            </div>
            <div className="overflow-auto rounded-lg" style={{ maxHeight: 'calc(100vh - 280px)', background: '#e5e7eb', padding: '8px' }}>
              <div style={{ transform: 'scale(0.56)', transformOrigin: 'top left', width: '179%' }}>
                <ReportPreview type={type} data={previewData} attachments={previewAttachments} />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Submit warning modal */}
      <Modal isOpen={showSubmitWarning} onClose={() => setShowSubmitWarning(false)} title="Submit Report?" size="sm">
        <div className="p-5 space-y-4">
          <div className="flex items-start gap-3 p-3 rounded-xl" style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.2)' }}>
            <AlertTriangle size={18} className="text-amber-700 flex-shrink-0 mt-0.5" />
            <div className="text-sm" style={{ color: 'var(--text-primary)' }}>
              <p className="font-semibold mb-1">Once submitted, this report cannot be edited.</p>
              <p style={{ color: 'var(--text-secondary)' }}>
                Your signature is attached and the report goes to a CWB supervisor for approval. Make sure all fields are complete and accurate.
                {isAdmin && ' As an admin, you can still edit it after submission.'}
              </p>
            </div>
          </div>
          <div className="flex gap-3 justify-end">
            <button type="button" onClick={() => setShowSubmitWarning(false)} className="btn-secondary text-sm">Cancel</button>
            <button type="button" onClick={handleSubmit} disabled={saving} className="btn-primary text-sm flex items-center gap-2">
              {saving ? <Spinner size="sm" /> : <Send size={14} />} Submit Report
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}