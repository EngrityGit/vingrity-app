import React, { useRef, useState } from 'react';
import { Camera, ImagePlus, Pencil, Plus, Trash2, Copy } from 'lucide-react';
import { cn } from '../utils/helpers';
import { showToast } from './ui';

/** Editors used by the Rail UT report (and the calibration-block / probe tables of the standard UT report). */

export interface CalBlock { type: string; serialNumber: string }
export interface ProbeRow { angle: string; probeType: string; crystalSize: string; freq: string; serial: string; damping: string; testFrom: string; reflector: string; transfer: string; refDb: string; refFsh: string; scanDb: string; range: string }
export interface RailRow { weldId: string; techInitials: string; date: string; acceptReject: string; comments: string; photoRef: string }

export const RAIL_CAL_DEFAULTS: CalBlock[] = [{ type: 'IIW', serialNumber: '' }, { type: 'Rail block', serialNumber: '' }];
const P = (angle: string, freq: string, testFrom: string, reflector: string): ProbeRow => ({ angle, probeType: 'Single', crystalSize: '½"', freq, serial: '', damping: '50', testFrom, reflector, transfer: '0', refDb: '', refFsh: '80', scanDb: '+6dB', range: '200' });
export const RAIL_PROBE_DEFAULTS: ProbeRow[] = [P('0', '5', 'Top of head', '3mm FBH'), P('45', '2.25', 'Top/Side', '3mm SDH'), P('70', '2.25', 'Top/Side', '3mm SDH'), P('70', '2.25', 'Base/Web', '3mm SDH')];

export const initialsOf = (name?: string) => {
  const w = (name || '').trim().split(/\s+/).filter(Boolean);
  return ((w.length > 1 ? w[0][0] + w[w.length - 1][0] : (w[0] || '').slice(0, 2)) || '').toUpperCase();
};
export const newRailRow = (initials: string, date: string, weldId = ''): RailRow => ({ weldId, techInitials: initials, date, acceptReject: '', comments: '', photoRef: '' });

const Lbl = ({ children }: { children: React.ReactNode }) => <label className="label">{children}</label>;
const In = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cn('input-field', p.className)} />;

/* ───────────── calibration blocks ───────────── */
const CAL_TYPES = ['IIW', 'DSC', 'V1', 'V2', 'Rail block', 'Step wedge', 'DAC block', 'Other'];
export function CalBlocksEditor({ rows, onChange }: { rows: CalBlock[]; onChange: (r: CalBlock[]) => void }) {
  const set = (i: number, patch: Partial<CalBlock>) => onChange(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-3">
      <datalist id="cal-types">{CAL_TYPES.map(t => <option key={t} value={t} />)}</datalist>
      {rows.length === 0 && <p className="text-[14px]" style={{ color: 'var(--text-muted)' }}>No calibration block added. Add the block you used, or the rail block for rail welds.</p>}
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <div><Lbl>Calibration block</Lbl><In list="cal-types" value={r.type} placeholder="e.g. IIW, Rail block" onChange={e => set(i, { type: e.target.value })} /></div>
          <div><Lbl>Serial number</Lbl><In value={r.serialNumber} placeholder="N/A if none" onChange={e => set(i, { serialNumber: e.target.value })} /></div>
          <button type="button" className="btn-ghost btn-sm !text-[#a7261b]" onClick={() => onChange(rows.filter((_, k) => k !== i))} aria-label="Remove block"><Trash2 size={15} /></button>
        </div>))}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary btn-sm" onClick={() => onChange([...rows, { type: '', serialNumber: '' }])}><Plus size={14} />Add calibration block</button>
        {!rows.some(r => /rail/i.test(r.type)) && <button type="button" className="btn-secondary btn-sm" onClick={() => onChange([...rows, { type: 'Rail block', serialNumber: '' }])}><Plus size={14} />Add rail calibration block</button>}
      </div>
    </div>
  );
}

/* ───────────── probe and technique details ───────────── */
const PROBE_TYPES = ['Single', 'Dual', 'Angle beam', 'TRL', 'Phased array'];
const TEST_FROM = ['Top of head', 'Top/Side', 'Base/Web', 'Top', 'Side', 'Web'];
const REFLECTORS = ['3mm FBH', '3mm SDH', '1.5mm SDH', '5mm FBH', 'Notch'];
export function ProbeRowsEditor({ rows, onChange }: { rows: ProbeRow[]; onChange: (r: ProbeRow[]) => void }) {
  const set = (i: number, k: keyof ProbeRow, v: string) => onChange(rows.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  const F = (i: number, k: keyof ProbeRow, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div><Lbl>{label}</Lbl><In value={rows[i][k]} onChange={e => set(i, k, e.target.value)} {...extra} /></div>);
  return (
    <div className="space-y-4">
      <datalist id="probe-types">{PROBE_TYPES.map(t => <option key={t} value={t} />)}</datalist>
      <datalist id="test-from">{TEST_FROM.map(t => <option key={t} value={t} />)}</datalist>
      <datalist id="reflectors">{REFLECTORS.map(t => <option key={t} value={t} />)}</datalist>
      {rows.map((r, i) => (
        <div key={i} className="rounded-lg border border-[#e2e7f1] bg-white p-4">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-medium">Probe {i + 1}{r.angle ? ` · ${r.angle}°` : ''}</span>
            <button type="button" className="btn-ghost btn-sm !text-[#a7261b]" onClick={() => onChange(rows.filter((_, k) => k !== i))}><Trash2 size={14} />Remove</button></div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {F(i, 'angle', 'Test angle (°)', { inputMode: 'decimal' })}
            {F(i, 'probeType', 'Probe type', { list: 'probe-types' })}
            {F(i, 'crystalSize', 'Crystal size')}
            {F(i, 'freq', 'Freq. (MHz)', { inputMode: 'decimal' })}
            {F(i, 'serial', 'Serial number')}
            {F(i, 'damping', 'Damping (Ω)')}
            {F(i, 'testFrom', 'Test from', { list: 'test-from' })}
            {F(i, 'reflector', 'Reference reflector', { list: 'reflectors' })}
            {F(i, 'transfer', 'Transfer value')}
            {F(i, 'refDb', 'Reference dB', { inputMode: 'decimal' })}
            {F(i, 'refFsh', 'Reference % FSH')}
            {F(i, 'scanDb', 'Scan dB')}
            {F(i, 'range', 'Range')}
          </div>
        </div>))}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary btn-sm" onClick={() => onChange([...rows, { ...(rows[rows.length - 1] || RAIL_PROBE_DEFAULTS[0]), serial: '', refDb: '' }])}><Copy size={14} />{rows.length ? 'Add another (copy of the last)' : 'Add probe'}</button>
        {rows.length === 0 && <button type="button" className="btn-secondary btn-sm" onClick={() => onChange(RAIL_PROBE_DEFAULTS.map(p => ({ ...p })))}>Use the standard rail set (0°, 45°, 70°, 70°)</button>}
      </div>
    </div>
  );
}

/* ───────────── rail results: one photo per weld ───────────── */
export function RailResultsEditor({ rows, onChange, photoUrl, onPhoto, onMarkup, defaultInitials, defaultDate }: {
  rows: RailRow[]; onChange: (r: RailRow[]) => void; photoUrl: (ref: string) => string | undefined;
  onPhoto: (index: number, file: File) => void; onMarkup: (index: number) => void; defaultInitials: string; defaultDate: string;
}) {
  const [range, setRange] = useState(false);
  const [rf, setRf] = useState({ prefix: '', from: '', to: '', result: '' });
  const set = (i: number, patch: Partial<RailRow>) => onChange(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const makeRange = () => {
    const a = parseInt(rf.from, 10), b = parseInt(rf.to, 10);
    if (isNaN(a) || isNaN(b) || b < a) { showToast('Enter a start and end number, for example 169 to 176', 'error'); return; }
    if (b - a >= 60) { showToast('Add up to 60 at a time', 'error'); return; }
    const w = rf.from.trim().length;
    const keep = rows.filter(r => r.weldId || r.photoRef);
    onChange([...keep, ...Array.from({ length: b - a + 1 }, (_, i) => ({ ...newRailRow(defaultInitials, defaultDate, `${rf.prefix}${String(a + i).padStart(w, '0')}`), acceptReject: rf.result }))]);
    setRange(false);
  };

  return (
    <div className="space-y-4">
      {rows.map((r, i) => {
        const url = r.photoRef ? photoUrl(r.photoRef) : undefined;
        return (
          <div key={i} className="rounded-lg border border-[#e2e7f1] bg-white p-4 space-y-4">
            <div className="flex items-center justify-between"><span className="text-[15px] font-medium">{r.weldId || `Weld ${i + 1}`}</span>
              <button type="button" className="btn-ghost btn-sm !text-[#a7261b]" onClick={() => onChange(rows.filter((_, k) => k !== i))}><Trash2 size={14} />Remove</button></div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="col-span-2 sm:col-span-1"><Lbl>Weld ID</Lbl><In value={r.weldId} placeholder="WE-05-169" onChange={e => set(i, { weldId: e.target.value })} /></div>
              <div><Lbl>Tech initials</Lbl><In value={r.techInitials} onChange={e => set(i, { techInitials: e.target.value.toUpperCase() })} /></div>
              <div className="col-span-2 sm:col-span-1"><Lbl>Inspection date</Lbl><In type="date" value={r.date} onChange={e => set(i, { date: e.target.value })} /></div>
              <div className="col-span-2 sm:col-span-1"><Lbl>Result</Lbl>
                <div className="grid grid-cols-2 gap-2">{['Accept', 'Reject'].map(v => (
                  <button key={v} type="button" aria-pressed={r.acceptReject === v} onClick={() => set(i, { acceptReject: r.acceptReject === v ? '' : v })}
                    className={cn('min-h-[42px] rounded-lg border text-[14.5px]', r.acceptReject === v ? (v === 'Accept' ? 'bg-[#e8f5ec] border-[#13663a] text-[#13663a] font-medium' : 'bg-[#fdeceb] border-[#b42318] text-[#b42318] font-medium') : 'bg-white border-[#c9d1e0] text-[#3d4452]')}>{v}</button>))}</div></div>
            </div>
            {r.acceptReject === 'Reject' && <div><Lbl>Indication / comments</Lbl><In value={r.comments} placeholder="Type, location, size" onChange={e => set(i, { comments: e.target.value })} /></div>}
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="w-full sm:w-56 h-40 rounded-md bg-[#f4f7fc] border border-[#e2e7f1] flex items-center justify-center overflow-hidden flex-shrink-0">
                {url ? <img src={url} alt={`Photo of ${r.weldId}`} className="max-w-full max-h-full object-contain" /> : <span className="text-[13.5px] text-[#9aa6bd]">No photo yet</span>}
              </div>
              <div className="flex flex-wrap content-start gap-2">
                <label className="btn-primary btn-sm cursor-pointer"><Camera size={15} />{url ? 'Retake' : 'Take photo'}
                  <input type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPhoto(i, f); }} /></label>
                <label className="btn-secondary btn-sm cursor-pointer"><ImagePlus size={15} />Gallery
                  <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPhoto(i, f); }} /></label>
                {url && <button type="button" className="btn-secondary btn-sm" onClick={() => onMarkup(i)}><Pencil size={14} />Mark up</button>}
              </div>
            </div>
          </div>);
      })}
      {range && (
        <div className="p-3 rounded-lg border border-[#cee7ff] bg-[#f2f8ff] grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
          <div className="col-span-2 sm:col-span-1"><Lbl>ID starts with</Lbl><In value={rf.prefix} placeholder="WE-05-" onChange={e => setRf({ ...rf, prefix: e.target.value })} /></div>
          <div><Lbl>From</Lbl><In inputMode="numeric" value={rf.from} placeholder="169" onChange={e => setRf({ ...rf, from: e.target.value })} /></div>
          <div><Lbl>To</Lbl><In inputMode="numeric" value={rf.to} placeholder="176" onChange={e => setRf({ ...rf, to: e.target.value })} /></div>
          <div><Lbl>Result</Lbl><select className="input-field" value={rf.result} onChange={e => setRf({ ...rf, result: e.target.value })}><option value="">Leave blank</option><option value="Accept">Accept</option></select></div>
          <button type="button" className="btn-primary" onClick={makeRange}>Add welds</button>
        </div>)}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={() => onChange([...rows, newRailRow(defaultInitials, defaultDate)])}><Plus size={16} />Add weld</button>
        <button type="button" className="btn-secondary" onClick={() => setRange(v => !v)}>Add a range of welds</button>
      </div>
    </div>
  );
}
