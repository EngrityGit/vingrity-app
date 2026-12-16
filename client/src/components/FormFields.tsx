import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import { showToast, Spinner } from './ui';
import { MicButton } from './Dictation';
import { cn } from '../utils/helpers';

/** Form fields shared by the report wizard and the new coating / third-party inspection steps. Defined at module level so they never remount while typing. */

// ─── Stable field components (MUST be outside render to avoid remount) ────────

interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string; span?: boolean;
}
export const WField = React.memo(function WField({ label, span, className, ...rest }: FieldProps) {
  return (
    <div className={cn(span ? 'sm:col-span-2' : '', className)}>
      <label className="label">{label}{rest.required && <span className="text-red-700 ml-0.5">*</span>}</label>
      <input {...rest} className="input-field" />
    </div>
  );
});

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string; options: string[]; span?: boolean; placeholder?: string;
}
export const WSelect = React.memo(function WSelect({ label, options, span, placeholder, className, ...rest }: SelectProps) {
  return (
    <div className={cn(span ? 'sm:col-span-2' : '', className)}>
      <label className="label">{label}{rest.required && <span className="text-red-700 ml-0.5">*</span>}</label>
      <div className="relative">
        <select {...rest} className="input-field appearance-none pr-8 cursor-pointer">
          <option value="">{placeholder ?? '— Select —'}</option>
          {options.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
        <svg className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: 'var(--text-muted)' }} viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </div>
    </div>
  );
});

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string; span?: boolean;
  aiKind?: 'scope' | 'conclusion' | 'limitations' | 'description';
  aiContext?: Record<string, unknown>;
  onText?: (text: string) => void;
}
export const WTextarea = React.memo(function WTextarea({ label, span, className, aiKind, aiContext, onText, ...rest }: TextareaProps) {
  const [busy, setBusy] = useState(false);
  const [prev, setPrev] = useState<string | null>(null);
  const improve = async () => {
    setBusy(true);
    try {
      const original = String(rest.value ?? '');
      const r = await api.aiEnhance({ text: original, kind: aiKind!, context: aiContext });
      setPrev(original); onText?.(r.text);
    } catch (e: unknown) { showToast(e instanceof Error ? e.message : 'AI assistant unavailable', 'error'); }
    setBusy(false);
  };
  return (
    <div className={cn(span ? 'sm:col-span-2' : '', className)}>
      <div className="flex items-center justify-between gap-2"><label className="label">{label}</label>{onText && <MicButton onText={t => onText(`${String(rest.value ?? '').trim()} ${t}`.trim())} className="-mt-1.5" />}</div>
      <textarea {...rest} className="input-field resize-y leading-relaxed" rows={rest.rows ?? 3} />
      {aiKind && (
        <div className="flex items-center gap-3 mt-1">
          <button type="button" onClick={improve} disabled={busy || (String(rest.value ?? '').trim().length < 3 && Object.values(aiContext || {}).filter(v => v && String(v).trim()).length < 2)} className="btn-ghost btn-sm !-ml-2">
            {busy ? <Spinner size="sm" /> : <Sparkles size={15} />} {String(rest.value ?? '').trim().length < 3 ? 'Draft with AI' : 'Improve wording with AI'}
          </button>
          {prev !== null && <button type="button" className="text-[13.5px] text-[#6a7384] underline" onClick={() => { onText?.(prev); setPrev(null); }}>Undo</button>}
        </div>
      )}
    </div>
  );
});

// ─── Section divider ──────────────────────────────────────────────────────────
export const SDiv = React.memo(function SDiv({ label }: { label: string }) {
  return (
    <div className="sm:col-span-2 flex items-center gap-3 pt-2">
      <span className="text-[10px] font-bold uppercase tracking-widest whitespace-nowrap text-[#0071fe]">{label}</span>
      <div className="flex-1 h-px" style={{ background: 'var(--border)' }} />
    </div>
  );
});

