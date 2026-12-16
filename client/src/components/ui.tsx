import React, { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { X, ChevronDown, Upload, Eye, EyeOff, AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '../utils/helpers';

// ── Modal ─────────────────────────────────────────────────────────────────────
export function Modal({ isOpen, onClose, title, children, size = 'md' }: {
  isOpen: boolean; onClose: () => void; title?: string; children: React.ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
}) {
  React.useEffect(() => {
    if (!isOpen) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [isOpen, onClose]);
  if (!isOpen) return null;
  const sizes = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl', full: 'max-w-7xl' };
  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 overflow-y-auto" onClick={onClose} role="dialog" aria-modal="true">
      <div className="fixed inset-0 bg-[#1b1b1b]/50" />
      <div className={cn('relative w-full rounded-xl bg-white animate-scale-in my-auto shadow-xl', sizes[size])} style={{ border: '1px solid var(--border)' }} onClick={e => e.stopPropagation()}>
        {title && (
          <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: '1px solid var(--border)' }}>
            <h2 className="text-[17px] font-semibold">{title}</h2>
            <button onClick={onClose} className="p-2 -mr-2 rounded-lg text-[#6a7384] hover:bg-[#ecf0f8]" aria-label="Close"><X size={18} /></button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

// ── Form fields ───────────────────────────────────────────────────────────────
function FieldError({ error }: { error?: string }) {
  return error ? <p className="text-[13px] text-[#b42318] flex items-center gap-1 mt-1"><AlertCircle size={13} />{error}</p> : null;
}

export function Input({ label, error, hint, icon, type = 'text', className, ...props }: {
  label?: string; error?: string; hint?: string; icon?: React.ReactNode; className?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  const pw = type === 'password';
  return (
    <div className={className}>
      {label && <label className="label">{label}{props.required && <span className="text-[#b42318]"> *</span>}</label>}
      <div className="relative">
        {icon && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6a7384]">{icon}</span>}
        <input {...props} type={pw ? (show ? 'text' : 'password') : type}
          className={cn('input-field', icon && 'pl-10', pw && 'pr-11', error && '!border-[#d92d20]')} />
        {pw && (
          <button type="button" onClick={() => setShow(v => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#6a7384] hover:text-[#1b1b1b]"
            aria-label={show ? 'Hide password' : 'Show password'}>
            {show ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </div>
      {hint && !error && <p className="help">{hint}</p>}
      <FieldError error={error} />
    </div>
  );
}

export function Select({ label, error, hint, children, className, ...props }: {
  label?: string; error?: string; hint?: string; className?: string;
} & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={className}>
      {label && <label className="label">{label}{props.required && <span className="text-[#b42318]"> *</span>}</label>}
      <div className="relative">
        <select {...props} className={cn('input-field pr-10 cursor-pointer', error && '!border-[#d92d20]')}>{children}</select>
        <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-[#6a7384]" />
      </div>
      {hint && !error && <p className="help">{hint}</p>}
      <FieldError error={error} />
    </div>
  );
}

export function Textarea({ label, error, hint, className, ...props }: {
  label?: string; error?: string; hint?: string; className?: string;
} & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <div className={className}>
      {label && <label className="label">{label}</label>}
      <textarea {...props} className={cn('input-field resize-y min-h-[96px] leading-relaxed', error && '!border-[#d92d20]')} />
      {hint && !error && <p className="help">{hint}</p>}
      <FieldError error={error} />
    </div>
  );
}

// ── Badge / status chip ───────────────────────────────────────────────────────
export function Badge({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn('badge', className)}>{children}</span>;
}

// ── Toast ─────────────────────────────────────────────────────────────────────
let _toastCallbacks: ((msg: { type: string; text: string }) => void)[] = [];
export function showToast(text: string, type: 'success' | 'error' | 'info' = 'success') {
  _toastCallbacks.forEach(cb => cb({ type, text }));
}

export function ToastContainer() {
  const [toasts, setToasts] = useState<{ id: number; type: string; text: string }[]>([]);
  React.useEffect(() => {
    const cb = (msg: { type: string; text: string }) => {
      const id = Date.now() + Math.random();
      setToasts(t => [...t, { id, ...msg }]);
      setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), msg.type === 'error' ? 6000 : 3500);
    };
    _toastCallbacks.push(cb);
    return () => { _toastCallbacks = _toastCallbacks.filter(x => x !== cb); };
  }, []);
  return (
    <div className="fixed top-4 right-4 z-[100] flex flex-col gap-2 pointer-events-none max-w-[calc(100vw-2rem)]" aria-live="polite">
      {toasts.map(t => (
        <div key={t.id} className="flex items-start gap-3 pl-4 pr-5 py-3 rounded-lg bg-white shadow-lg text-[15px] animate-slide-up pointer-events-auto max-w-sm"
          style={{ border: '1px solid var(--border)', borderLeft: `4px solid ${t.type === 'error' ? '#d92d20' : t.type === 'info' ? '#0071fe' : '#13803f'}` }}>
          {t.type === 'success' && <CheckCircle2 size={18} className="text-[#13803f] mt-0.5 flex-shrink-0" />}
          {t.type === 'error' && <AlertCircle size={18} className="text-[#d92d20] mt-0.5 flex-shrink-0" />}
          {t.type === 'info' && <Info size={18} className="text-[#0071fe] mt-0.5 flex-shrink-0" />}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}

// ── Spinner / loaders ─────────────────────────────────────────────────────────
export function Spinner({ size = 'md', className }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const s = { sm: 'w-4 h-4', md: 'w-5 h-5', lg: 'w-7 h-7' };
  return <div className={cn('rounded-full animate-spin border-2', s[size], className)} style={{ borderColor: '#cee7ff', borderTopColor: '#0071fe' }} />;
}

export function PageLoader() {
  return (
    <div className="flex items-center justify-center min-h-[300px]">
      <div className="flex flex-col items-center gap-3"><Spinner size="lg" /><p className="text-[14px] text-[#6a7384]">Loading…</p></div>
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────────
export function EmptyState({ icon, title, description, action }: {
  icon?: React.ReactNode; title: string; description?: string; action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-14 text-center gap-1.5">
      {icon && <div className="mb-2 text-[#9aa3b5]">{icon}</div>}
      <h3 className="font-semibold text-[16px]">{title}</h3>
      {description && <p className="text-[14.5px] max-w-sm text-[#6a7384]">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ── File upload ───────────────────────────────────────────────────────────────
export function FileUploadZone({ onFiles, accept, multiple = true, maxSize = 20 }: {
  onFiles: (files: File[]) => void; accept?: string; multiple?: boolean; maxSize?: number;
}) {
  const [drag, setDrag] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const drop = (e: React.DragEvent) => {
    e.preventDefault(); setDrag(false);
    const files = Array.from(e.dataTransfer.files).filter(f => f.size <= maxSize * 1024 * 1024);
    if (files.length) onFiles(files);
  };
  return (
    <div onDrop={drop} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onClick={() => ref.current?.click()}
      role="button" tabIndex={0} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && ref.current?.click()}
      className="border border-dashed rounded-lg p-7 text-center cursor-pointer transition-colors"
      style={{ borderColor: drag ? '#0071fe' : '#b8c2d6', background: drag ? '#f2f8ff' : '#fafbfe' }}>
      <Upload size={20} className="mx-auto mb-2 text-[#0071fe]" />
      <p className="text-[15px]">Drop files here or <span className="text-[#0071fe] font-medium">browse</span></p>
      <p className="text-[13px] mt-1 text-[#6a7384]">Up to {maxSize} MB per file</p>
      <input ref={ref} type="file" accept={accept} multiple={multiple} className="hidden"
        onChange={e => { const f = Array.from(e.target.files || []); if (f.length) onFiles(f); e.target.value = ''; }} />
    </div>
  );
}

// ── Confirm dialog ────────────────────────────────────────────────────────────
export function ConfirmDialog({ isOpen, onClose, onConfirm, title, message, confirmLabel = 'Confirm', danger = false }: {
  isOpen: boolean; onClose: () => void; onConfirm: () => void; title: string; message: string; confirmLabel?: string; danger?: boolean;
}) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} size="sm">
      <div className="p-6 space-y-5">
        <div><h3 className="font-semibold text-[17px]">{title}</h3><p className="text-[15px] mt-1.5 text-[#3d4452]">{message}</p></div>
        <div className="flex gap-3 justify-end">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button onClick={() => { onConfirm(); onClose(); }} className={danger ? 'btn-danger' : 'btn-primary'}>{confirmLabel}</button>
        </div>
      </div>
    </Modal>
  );
}

// ── Stat card ─────────────────────────────────────────────────────────────────
export function StatCard({ label, value, sub, to }: { label: string; value: string | number; sub?: string; icon?: React.ReactNode; color?: string; to?: string }) {
  const body = (
    <div className="card h-full !p-5 hover:border-[#b8c2d6] transition-colors">
      <div className="text-[14px] text-[#6a7384]">{label}</div>
      <div className="text-[30px] font-semibold tabular-nums leading-tight mt-1">{value}</div>
      {sub && <div className="text-[13px] mt-0.5 text-[#6a7384]">{sub}</div>}
    </div>
  );
  return to ? <Link to={to} className="block">{body}</Link> : body;
}

// ── Page header ───────────────────────────────────────────────────────────────
export function SectionHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between mb-6 flex-wrap gap-3">
      <div><h1 className="page-title">{title}</h1>{description && <p className="text-[15px] mt-1 text-[#6a7384] max-w-2xl">{description}</p>}</div>
      {actions && <div className="flex gap-2 flex-wrap">{actions}</div>}
    </div>
  );
}

// ── Search ────────────────────────────────────────────────────────────────────
export function SearchInput({ value, onChange, placeholder = 'Search…' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="relative">
      <svg className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-[#6a7384]" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
      </svg>
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="input-field pl-10" />
    </div>
  );
}

// ── Tabs ──────────────────────────────────────────────────────────────────────
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className="flex gap-1 overflow-x-auto no-scrollbar" style={{ borderBottom: '1px solid var(--border)' }} role="tablist">
      {tabs.map(t => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cn('px-4 py-3 text-[15px] whitespace-nowrap -mb-px border-b-2 transition-colors',
            value === t.id ? 'border-[#0071fe] text-[#1b1b1b] font-medium' : 'border-transparent text-[#6a7384] hover:text-[#1b1b1b]')}>
          {t.label}{t.count !== undefined && <span className="ml-2 text-[12.5px] px-1.5 py-0.5 rounded-full bg-[#ecf0f8] text-[#3d4452]">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ── Status chip & avatar ──────────────────────────────────────────────────────
export function Avatar({ name, size = 36 }: { name?: string; size?: number }) {
  const initials = (name || '?').split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase()).join('');
  return <div className="rounded-full flex items-center justify-center font-medium flex-shrink-0 bg-[#cee7ff] text-[#004fb4]" style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials}</div>;
}

export function Notice({ tone = 'info', children, title }: { tone?: 'info' | 'warn' | 'error' | 'success'; children: React.ReactNode; title?: string }) {
  const t = { info: ['#f2f8ff', '#b5d9ff', '#004fb4'], warn: ['#fff8ea', '#f7e0b4', '#85540a'], error: ['#fef3f2', '#f6cfcb', '#a7261b'], success: ['#eefaf2', '#cbe8d5', '#13663a'] }[tone];
  return (
    <div className="rounded-lg px-4 py-3 text-[14.5px]" style={{ background: t[0], border: `1px solid ${t[1]}`, color: t[2] }} role={tone === 'error' ? 'alert' : undefined}>
      {title && <div className="font-medium mb-0.5">{title}</div>}{children}
    </div>
  );
}
