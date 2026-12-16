import React from 'react';
import { Plus, Trash2, Copy } from 'lucide-react';
import { cn } from '../utils/helpers';
import type { Row } from '../lib/coating';

/**
 * One card per row, laid out for a phone. Used by the coating and third-party inspection forms
 * so every table in the app looks and behaves the same way.
 */
export interface RowField {
  key: string; label: string;
  type?: 'text' | 'number' | 'select' | 'date' | 'datetime' | 'result' | 'textarea';
  options?: string[]; suggestions?: string[];
  cols?: 1 | 2 | 3 | 4;           // how many of the card's columns this field spans
  placeholder?: string; unit?: string;
}
export interface Chip { label: string; value: string; tone?: 'ok' | 'bad' | 'muted' }

interface Props {
  title: string; rows: Row[]; fields: RowField[]; blank: () => Row; onChange: (rows: Row[]) => void;
  columns?: 2 | 3 | 4 | 6;
  rowTitle?: (row: Row, i: number) => string;
  chips?: (row: Row) => Chip[];
  note?: (row: Row) => string;                                        // small warning line under the fields
  onRowChange?: (next: Row, prev: Row, key: string) => Row;           // recalculate suggested values
  addLabel?: string; empty?: string; hint?: React.ReactNode; extra?: React.ReactNode; idPrefix: string;
}

const TONE = { ok: 'bg-[#e8f5ec] text-[#13663a] border-[#cbe8d5]', bad: 'bg-[#fdeceb] text-[#a7261b] border-[#f6cfcb]', muted: 'bg-[#f4f7fc] text-[#3d4452] border-[#e2e7f1]' };
const COLS: Record<number, string> = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4', 6: 'sm:grid-cols-6' };
const SPAN: Record<number, string> = { 1: '', 2: 'col-span-2', 3: 'col-span-2 sm:col-span-3', 4: 'col-span-2 sm:col-span-4' };

export function RowCards({ title, rows, fields, blank, onChange, columns = 4, rowTitle, chips, note, onRowChange, addLabel = 'Add row', empty = 'Nothing added yet.', hint, extra, idPrefix }: Props) {
  const patch = (i: number, key: string, value: string) => {
    const prev = rows[i]; let next: Row = { ...prev, [key]: value };
    if (key === 'acceptReject') next.manual = value ? '1' : '';           // choosing a result by hand stops the automatic suggestion
    if (onRowChange) next = onRowChange(next, prev, key);
    onChange(rows.map((r, j) => (j === i ? next : r)));
  };
  const resultColor = (v: string) => (v === 'Accept' ? '#13663a' : v === 'Reject' ? '#b42318' : undefined);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="section-title">{title}{rows.length ? <span className="text-[#6a7384] font-normal"> · {rows.length}</span> : null}</h3>
        <div className="flex flex-wrap gap-2">{extra}<button type="button" className="btn-secondary btn-sm" onClick={() => onChange([...rows, blank()])}><Plus size={15} />{addLabel}</button></div>
      </div>
      {hint && <p className="text-[13.5px] text-[#6a7384] -mt-1">{hint}</p>}
      {rows.length === 0 && <div className="rounded-lg border border-dashed border-[#c9d1e0] bg-[#fbfcfe] px-4 py-6 text-center text-[14.5px] text-[#6a7384]">{empty}</div>}
      {rows.map((row, i) => {
        const cs = chips?.(row) || []; const warn = note?.(row);
        return (
          <div key={i} className="rounded-lg border bg-white p-3.5" style={{ borderColor: 'var(--border)' }}>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[14px] font-medium text-[#3d4452]">{rowTitle ? rowTitle(row, i) : `${i + 1}`}</span>
              <span className="flex gap-1">
                <button type="button" className="p-1.5 rounded-md text-[#6a7384] hover:bg-[#ecf0f8]" aria-label="Duplicate row" title="Duplicate" onClick={() => onChange([...rows.slice(0, i + 1), { ...row, manual: '' }, ...rows.slice(i + 1)])}><Copy size={15} /></button>
                <button type="button" className="p-1.5 rounded-md text-[#6a7384] hover:bg-[#fdeceb] hover:text-[#a7261b]" aria-label="Remove row" title="Remove" onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
              </span>
            </div>
            <div className={cn('grid grid-cols-2 gap-x-3 gap-y-2.5', COLS[columns])}>
              {fields.map(f => {
                const id = `${idPrefix}-${i}-${f.key}`; const type = f.type || 'text'; const value = row[type === 'result' ? 'acceptReject' : f.key] ?? '';
                const key = type === 'result' ? 'acceptReject' : f.key;
                return (
                  <div key={f.key} className={SPAN[f.cols || 1]}>
                    <label htmlFor={id} className="label !text-[12.5px] !mb-1">{f.label}{f.unit ? <span className="text-[#8b94a6] font-normal"> ({f.unit})</span> : null}</label>
                    {type === 'select' || type === 'result' ? (
                      <div className="relative">
                        <select id={id} className="input-field !min-h-[40px] !py-1.5 pr-8 cursor-pointer" value={value} style={type === 'result' ? { color: resultColor(value), fontWeight: value ? 600 : 400 } : undefined} onChange={e => patch(i, key, e.target.value)}>
                          <option value="">{type === 'result' ? '—' : 'Select'}</option>
                          {(type === 'result' ? ['Accept', 'Reject', 'N/A'] : f.options || []).map(o => <option key={o} value={o}>{o}</option>)}
                        </select>
                        <svg className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6a7384]" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" /></svg>
                      </div>
                    ) : type === 'textarea' ? (
                      <textarea id={id} rows={2} className="input-field resize-y !min-h-[40px]" value={value} placeholder={f.placeholder} onChange={e => patch(i, key, e.target.value)} />
                    ) : (
                      <>
                        <input id={id} className="input-field !min-h-[40px] !py-1.5" value={value} placeholder={f.placeholder}
                          type={type === 'date' ? 'date' : type === 'datetime' ? 'datetime-local' : 'text'} inputMode={type === 'number' ? 'decimal' : undefined}
                          list={f.suggestions ? `${id}-list` : undefined} onChange={e => patch(i, key, e.target.value)} />
                        {f.suggestions && <datalist id={`${id}-list`}>{f.suggestions.map(o => <option key={o} value={o} />)}</datalist>}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            {(cs.length > 0 || warn) && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {cs.map(c => <span key={c.label} className={cn('inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12.5px] border', TONE[c.tone || 'muted'])}><span className="opacity-70">{c.label}</span><b className="font-semibold">{c.value}</b></span>)}
                {warn && <span className="text-[13px] text-[#a7261b]">{warn}</span>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
