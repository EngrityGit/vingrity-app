import React, { useEffect, useState } from 'react';
import { Sparkles, CheckCircle2, Wand2 } from 'lucide-react';
import { api } from '../lib/api';
import { Spinner, Notice, Badge, showToast } from './ui';
import { CHIP, formatDateTime } from '../utils/helpers';

const SEV: Record<string, { label: string; cls: string }> = {
  critical: { label: 'Must fix', cls: CHIP.red },
  warning: { label: 'Check', cls: CHIP.amber },
  suggestion: { label: 'Suggestion', cls: CHIP.blue },
};
const FIELD_NAMES: Record<string, string> = { scopeOfWork: 'scope of work', conclusion: 'conclusion', examLimitations: 'examination limitations', examinedItems: 'items examined', project: 'project', location: 'location', surfacePrepComments: 'surface preparation comments' };

/**
 * Report review. Automatic checks always run; AI review is added when a provider is connected.
 * Findings that are about a text field have a "Fix with AI" button that rewrites that field.
 */
export default function ReviewPanel({ reportId, initial, getData, onApply }: {
  reportId: string; initial?: any; getData?: () => unknown; onApply?: (field: string, value: string) => Promise<void> | void;
}) {
  const [res, setRes] = useState<any>(initial || null);
  const [busy, setBusy] = useState(false);
  const [fixing, setFixing] = useState<number | 'all' | null>(null);
  const [applied, setApplied] = useState<Record<string, { previous: string; explanation: string; field: string }>>({});
  const [error, setError] = useState('');
  const [providers, setProviders] = useState<{ id: string; label: string; model: string }[]>([]);
  const [provider, setProvider] = useState('');
  useEffect(() => { api.aiAvailable().then(a => { setProviders(a.providers); setProvider(a.default || ''); }).catch(() => {}); }, []);
  useEffect(() => { if (initial) setRes(initial); }, [initial]);

  const run = async () => {
    setBusy(true); setError(''); setApplied({});
    try { setRes(await api.aiReview(reportId, getData?.(), provider || undefined)); } catch (e: any) { setError(e.message); }
    setBusy(false);
  };

  const key = (f: any) => `${f.field}|${f.issue}`;
  const fixOne = async (f: any): Promise<boolean> => {
    try {
      const r = await api.aiFix(reportId, f, getData?.(), provider || undefined);
      await onApply?.(r.field, r.value);
      setApplied(a => ({ ...a, [key(f)]: { previous: r.previous, explanation: r.explanation, field: r.field } }));
      return true;
    } catch (e: any) { showToast(e.message, 'error'); return false; }
  };
  const undo = async (f: any) => {
    const a = applied[key(f)]; if (!a) return;
    await onApply?.(a.field, a.previous);
    setApplied(x => { const n = { ...x }; delete n[key(f)]; return n; });
  };

  const order = ['critical', 'warning', 'suggestion'];
  const findings = (res?.findings || []).slice().sort((a: any, b: any) => order.indexOf(a.severity) - order.indexOf(b.severity));
  const fixable = findings.filter((f: any) => f.fixable && !applied[key(f)] && onApply);

  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="section-title">Report review</h2><p className="text-[14px] text-[#6a7384] mt-0.5">Finds missing information and inconsistencies, and can correct the wording for you.</p></div>
        <div className="flex items-center gap-2">
          {providers.length > 1 && <select value={provider} onChange={e => setProvider(e.target.value)} className="input-field !w-auto !min-h-[38px]" aria-label="AI provider">{providers.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select>}
          <button className="btn-secondary" onClick={run} disabled={busy}>{busy ? <Spinner size="sm" /> : <Sparkles size={16} />}{res ? 'Review again' : 'Review with AI'}</button>
        </div>
      </div>
      {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
      {res && (
        <div className="mt-5 space-y-4">
          <div className="text-[14px] text-[#6a7384]">Reviewed {formatDateTime(res.reviewedAt)}{res.ai ? ` · ${providers.find(p => p.id === res.ai.provider)?.label || res.ai.provider}` : ''}</div>
          {res.aiError && <Notice tone="warn">{res.aiError}</Notice>}
          {res.ai?.summary && <p className="text-[15px] leading-relaxed">{res.ai.summary}</p>}
          {findings.length === 0 ? (
            <Notice tone="success"><span className="inline-flex items-center gap-2"><CheckCircle2 size={17} />No problems found.</span></Notice>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[14.5px]"><b className="font-medium">{res.critical}</b> to fix · <b className="font-medium">{res.warnings}</b> to check · <b className="font-medium">{res.suggestions}</b> suggestion{res.suggestions === 1 ? '' : 's'}</p>
                {fixable.length > 1 && <button className="btn-primary btn-sm" disabled={fixing !== null} onClick={async () => { setFixing('all'); for (const f of fixable) await fixOne(f); setFixing(null); }}>{fixing === 'all' ? <Spinner size="sm" className="!border-white/40 !border-t-white" /> : <Wand2 size={15} />}Fix all with AI ({fixable.length})</button>}
              </div>
              <ul className="divide-y divide-[#eef1f7] rounded-lg border border-[#e2e7f1]">
                {findings.map((f: any, i: number) => {
                  const done = applied[key(f)];
                  return (
                    <li key={i} className="p-4 flex flex-wrap sm:flex-nowrap gap-3 items-start">
                      <div className="flex-shrink-0 pt-0.5">{done ? <Badge className={CHIP.green}>Fixed</Badge> : <Badge className={SEV[f.severity].cls}>{SEV[f.severity].label}</Badge>}</div>
                      <div className="min-w-0 flex-1">
                        <p className={`text-[15px] ${done ? 'text-[#6a7384] line-through' : ''}`}>{f.issue}</p>
                        {done ? <p className="text-[14px] text-[#13663a] mt-1">{done.explanation || `The ${FIELD_NAMES[done.field] || 'text'} was updated.`}</p> : f.fix && <p className="text-[14px] text-[#3d4452] mt-1">{f.fix}</p>}
                        <p className="text-[12.5px] text-[#6a7384] mt-1">{f.source === 'ai' ? 'AI review' : 'Automatic check'}</p>
                      </div>
                      {done ? <button className="btn-ghost btn-sm flex-shrink-0" onClick={() => undo(f)}>Undo</button>
                        : f.fixable && onApply ? <button className="btn-secondary btn-sm flex-shrink-0" disabled={fixing !== null} onClick={async () => { setFixing(i); await fixOne(f); setFixing(null); }}>{fixing === i ? <Spinner size="sm" /> : <Wand2 size={15} />}Fix with AI</button> : null}
                    </li>);
                })}
              </ul>
            </>)}
        </div>
      )}
    </section>
  );
}
