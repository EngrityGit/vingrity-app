import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Clock, Lock, Pencil, Plus, Printer, Send, Square, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { useShift, useNow, timerText } from '../lib/shift';
import { Badge, ConfirmDialog, Modal, Notice, PageLoader, Spinner, Textarea, showToast } from '../components/ui';
import { EndWorkModal } from '../components/Clock';
import DigitalSignatureBlock, { SignatureInput, type DigitalSignatureData } from '../components/DigitalSignature';
import { clockTime, decimalHours, formatDate, formatDateTime, getReportTypeName, getStatusColor, hoursText, statusLabel, toLocalDate, toLocalTime } from '../utils/helpers';
import type { EntryType, TimeEntry, Timesheet } from '../types';
import { RowCards } from '../components/RowCards';
import { FLHA_ITEMS, RT_NOTES, EQUIP_QUICK, initialsOf } from '../lib/flha';

const TYPES: { id: EntryType; label: string }[] = [
  { id: 'work', label: 'Work' },
  { id: 'travel', label: 'Travel' },
  { id: 'standby', label: 'Standby' },
];
const dtLocal = (iso: string | null) => (iso ? `${toLocalDate(new Date(iso))}T${toLocalTime(iso)}` : '');

function Step({ n, label, done, active }: { n: number; label: string; done: boolean; active: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-2 text-[14px]"
      style={{ color: done ? '#13663a' : active ? 'var(--text-primary)' : 'var(--text-muted)' }}
    >
      <span
        className="w-6 h-6 rounded-full text-[12px] flex items-center justify-center border"
        style={{
          background: done ? '#e8f5ec' : '#fff',
          borderColor: done ? '#cbe8d5' : active ? '#0071fe' : 'var(--border-inp)',
        }}
      >
        {done ? <Check size={13} /> : n}
      </span>
      {label}
    </span>
  );
}

function EntryModal({
  sheet,
  entry,
  onClose,
  onSaved,
}: {
  sheet: Timesheet;
  entry: TimeEntry | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [type, setType] = useState<EntryType>(entry?.entryType || 'work');
  const [start, setStart] = useState(entry ? dtLocal(entry.startedAt) : `${sheet.workDate}T07:00`);
  const [end, setEnd] = useState(entry ? dtLocal(entry.endedAt) : `${sheet.workDate}T15:30`);
  const [brk, setBrk] = useState(String(entry?.breakMinutes ?? 30));
  const [note, setNote] = useState(entry?.note || '');
  const [busy, setBusy] = useState(false);
  const running = !!entry && !entry.endedAt;
  const mins = end && start ? Math.round((+new Date(end) - +new Date(start)) / 60000) - (parseInt(brk) || 0) : 0;

  const save = async () => {
    setBusy(true);
    try {
      const body: any = { entryType: type, startedAt: new Date(start).toISOString(), breakMinutes: parseInt(brk) || 0, note };
      if (!running) body.endedAt = new Date(end).toISOString();
      if (entry) await api.updateTimeEntry(sheet.id, entry.id, body);
      else await api.addTimeEntry(sheet.id, body);
      onSaved();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
    setBusy(false);
  };

  return (
    <Modal isOpen onClose={onClose} title={entry ? 'Edit time' : 'Add time'} size="md">
      <div className="p-6 space-y-4">
        <div className="flex gap-2">
          {TYPES.map(t => (
            <button
              key={t.id}
              type="button"
              aria-pressed={type === t.id}
              onClick={() => setType(t.id)}
              className="px-4 min-h-[40px] rounded-lg text-[14.5px] border"
              style={{
                background: type === t.id ? '#0071fe' : '#fff',
                color: type === t.id ? '#fff' : 'var(--text-primary)',
                borderColor: type === t.id ? '#0071fe' : 'var(--border-inp)',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Started</label>
            <input type="datetime-local" className="input-field" value={start} onChange={e => setStart(e.target.value)} />
          </div>
          <div>
            <label className="label">Finished</label>
            <input type="datetime-local" className="input-field" value={end} disabled={running} onChange={e => setEnd(e.target.value)} />
            {running && <p className="help">Still on the clock. Use End work to finish.</p>}
          </div>
          <div>
            <label className="label">Unpaid break (minutes)</label>
            <input inputMode="numeric" className="input-field" value={brk} onChange={e => setBrk(e.target.value.replace(/\D/g, ''))} />
          </div>
          <div>
            <label className="label">Note</label>
            <input className="input-field" value={note} onChange={e => setNote(e.target.value)} placeholder="Optional" />
          </div>
        </div>
        {!running && (
          <div className="rounded-lg bg-[#f4f7fc] px-4 py-3 text-[15px] flex justify-between">
            <span className="text-[#3d4452]">Time to record</span>
            <b className="tabular-nums">{mins > 0 ? hoursText(mins) : '—'}</b>
          </div>
        )}
        <div className="flex justify-end gap-3">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || !start || (!running && (!end || mins <= 0))} onClick={save}>
            {busy ? <Spinner size="sm" /> : null}Save
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function TimesheetDetail() {
  const { id } = useParams<{ id: string }>();
  const nav = useNavigate();
  const { user } = useAuthStore();
  const [sheet, setSheet] = useState<Timesheet | null>(null);
  const [error, setError] = useState('');
  const [extras, setExtras] = useState<Record<string, any>>({});
  const [repName, setRepName] = useState('');
  const [saved, setSaved] = useState<'' | 'saving' | 'saved'>('');
  const [entry, setEntry] = useState<TimeEntry | 'new' | null>(null);
  const [ending, setEnding] = useState(false);
  const [del, setDel] = useState(false);
  const [reject, setReject] = useState(false);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useShift(s => s.active);
  const now = useNow();
  const loaded = useRef(false);

  const load = useCallback(
    () =>
      api
        .getTimesheet(id!)
        .then((s: Timesheet) => {
          setSheet(s);
          if (!loaded.current) {
            setExtras(s.data || {});
            setRepName(s.clientRepName || '');
            loaded.current = true;
          }
        })
        .catch(e => setError(e.message)),
    [id]
  );

  useEffect(() => {
    loaded.current = false;
    load();
  }, [load, active?.clientRef]);

  // extras and the client's name save automatically shortly after typing stops
  const dirty = useRef(false);
  useEffect(() => {
    if (!loaded.current || !dirty.current || !sheet?.canEdit) return;
    setSaved('saving');
    const t = setTimeout(() => {
      api
        .updateTimesheet(sheet.id, { data: extras, clientRepName: repName })
        .then(() => {
          setSaved('saved');
          dirty.current = false;
        })
        .catch(e => {
          setSaved('');
          showToast(e.message, 'error');
        });
    }, 900);
    return () => clearTimeout(t);
  }, [extras, repName, sheet?.canEdit, sheet?.id]);

  const setX = (k: string, v: any) => {
    dirty.current = true;
    setExtras(x => ({ ...x, [k]: v }));
  };

  if (error) return <Notice tone="error">{error}</Notice>;
  if (!sheet) return <PageLoader />;

  const t = sheet.totals;
  const manager = user?.role === 'admin' || user?.role === 'supervisor';
  const mine = sheet.userId === user?.id;
  const edit = !!sheet.canEdit;
  const entries = sheet.entries || [];
  const running = entries.find(e => !e.endedAt);
  const reportTypes = Array.from(new Set((sheet.reports || []).map(r => r.type)));
  const scopeHint = reportTypes.join(', ');
  const flha: Record<string, string> = extras.flha || {};
  const answered = FLHA_ITEMS.filter(i => flha[i.key]).length;
  const equipment: Record<string, string>[] = extras.equipment || [];
  const rtFilm: Record<string, string>[] = extras.rtFilm || [];
  const hazards: Record<string, string>[] = extras.hazards || [];
  const crew: Record<string, string>[] = extras.crew || [];
  const showRt = rtFilm.length > 0 || /RT/i.test(extras.scope || scopeHint);

  // Parse technician digital signatures
  const techSignatures: DigitalSignatureData[] =
    extras.signatures && extras.signatures.length > 0
      ? extras.signatures
      : sheet.technicianSignature
      ? [
          {
            id: 'tech-sig-legacy',
            signerName: sheet.technicianName || user?.name || 'Technician',
            signerRole: user?.role === 'admin' ? 'Administrator' : user?.role === 'supervisor' ? 'Supervisor' : 'NDT Technician',
            signerEmail: user?.email || '',
            signerPhone: user?.phone || '',
            organization: 'Vingrity NDT & Technical Inc.',
            statement: 'I confirm these hours and job details are accurate.',
            signatureDataUrl: sheet.technicianSignature,
            signatureType: 'draw',
            timestamp: sheet.updatedAt || new Date().toISOString(),
          },
        ]
      : [];

  const hasTime = t.totalMinutes > 0;
  const hasDetails = !!((extras.scope || scopeHint) && (equipment.length || extras.location || sheet.location));
  const hasSafety = answered === FLHA_ITEMS.length || hazards.length > 0;
  const signed = !!sheet.technicianSignature || techSignatures.length > 0;

  const setFlha = (k: string, v: string) => setX('flha', { ...flha, [k]: flha[k] === v ? undefined : v });

  const act = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      showToast(ok);
      await load();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
    setBusy(false);
  };

  const handleTechSignaturesChange = (sigs: DigitalSignatureData[]) => {
    const primarySig = sigs[sigs.length - 1]?.signatureDataUrl || null;
    setX('signatures', sigs);
    act(
      () =>
        api.updateTimesheet(sheet.id, {
          technicianSignature: primarySig,
          data: { ...extras, signatures: sigs },
        }),
      primarySig ? 'Digital signature saved' : 'Signature removed'
    );
  };

  const submit = async () => {
    if (dirty.current) await api.updateTimesheet(sheet.id, { data: extras, clientRepName: repName }).catch(() => {});
    dirty.current = false;
    act(() => api.submitTimesheet(sheet.id), 'Timesheet submitted for approval');
  };

  return (
    <div className="space-y-6 animate-fade-in pb-24">
      <Link to="/timesheets" className="inline-flex items-center gap-2 text-[14.5px] text-[#3d4452] hover:text-[#0071fe] no-print">
        <ArrowLeft size={16} /> All timesheets
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title">{sheet.sheetNumber}</h1>
            <Badge className={getStatusColor(sheet.status)}>{statusLabel(sheet.status)}</Badge>
            {sheet.locked && <Lock size={16} className="text-[#6a7384]" aria-label="Locked" />}
          </div>
          <p className="text-[15px] text-[#6a7384] mt-1">
            {formatDate(sheet.workDate)} ·{' '}
            <Link className="text-[#0071fe]" to={`/jobs/${sheet.jobId}`}>
              {sheet.jobNumber} {sheet.jobTitle}
            </Link>{' '}
            · {sheet.clientName}
            {!mine && ` · ${sheet.technicianName}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" onClick={() => window.open(`/timesheets/${sheet.id}/print`, '_blank')}>
            <Printer size={16} /> Print / PDF
          </button>
          {manager && sheet.status === 'pending_review' && (
            <>
              <button className="btn-secondary" onClick={() => setReject(true)}>
                Send back
              </button>
              <button className="btn-primary" disabled={busy} onClick={() => act(() => api.approveTimesheet(sheet.id), 'Timesheet approved')}>
                <Check size={16} /> Approve
              </button>
            </>
          )}
          {(manager || (mine && sheet.status === 'draft')) && !(sheet.status === 'approved' && user?.role !== 'admin') && (
            <button className="btn-danger" onClick={() => setDel(true)}>
              <Trash2 size={15} /> Delete
            </button>
          )}
        </div>
      </div>

      {sheet.status === 'rejected' && sheet.reviewComment && <Notice tone="error" title="Changes requested">{sheet.reviewComment}</Notice>}
      {sheet.status === 'pending_review' && mine && !manager && (
        <Notice tone="info" title="Waiting for approval">
          Your timesheet is signed and with a supervisor. You will be notified when it is approved or sent back.
        </Notice>
      )}
      {sheet.status === 'approved' && (
        <Notice tone="success" title="Approved and locked">
          Approved by {sheet.approverName || 'a supervisor'} on {formatDateTime(sheet.approvedAt)}.
        </Notice>
      )}

      {mine && edit && (
        <div className="flex flex-wrap gap-x-6 gap-y-2 card !py-3.5">
          <Step n={1} label="Record your time" done={hasTime} active={!hasTime} />
          <Step n={2} label="Job details" done={hasDetails} active={hasTime && !hasDetails} />
          <Step n={3} label="Safety check" done={hasSafety} active={hasTime && hasDetails && !hasSafety} />
          <Step n={4} label="Sign and submit" done={signed} active={hasTime && hasDetails && hasSafety && !signed} />
        </div>
      )}

      <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          ['Total', t.totalMinutes, true],
          ['Regular', t.regularMinutes],
          [`Overtime (after ${t.otAfterHours} h)`, t.overtimeMinutes],
          ['Travel', t.travelMinutes],
          ['Standby', t.standbyMinutes],
        ].map(([l, m, big]) => (
          <div key={String(l)} className={`card !p-4 ${big ? 'col-span-2 sm:col-span-1' : ''}`}>
            <div className="text-[13px] text-[#6a7384]">{l as string}</div>
            <div className="text-[24px] font-semibold tabular-nums leading-tight">
              {decimalHours(m as number)}
              <span className="text-[14px] font-normal text-[#6a7384]"> h</span>
            </div>
            <div className="text-[12.5px] text-[#6a7384]">{hoursText(m as number)}</div>
          </div>
        ))}
      </section>

      <section className="card !p-0 overflow-hidden">
        <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border)' }}>
          <h2 className="section-title">1. Time recorded</h2>
          {edit && mine && (
            <button className="btn-secondary btn-sm" onClick={() => setEntry('new')}>
              <Plus size={15} /> Add time
            </button>
          )}
        </div>
        {running && (
          <div className="px-5 py-4 bg-[#eefaf2] flex flex-wrap items-center justify-between gap-3" style={{ borderBottom: '1px solid #cbe8d5' }}>
            <div>
              <div className="text-[14px] text-[#13663a] flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#1fa75a] animate-pulse" /> On the clock since {clockTime(running.startedAt)}
              </div>
              <div className="text-[28px] font-semibold tabular-nums leading-tight">{timerText(running.startedAt, now)}</div>
            </div>
            {mine && active && (
              <button className="btn-primary" onClick={() => setEnding(true)}>
                <Square size={15} /> End work
              </button>
            )}
          </div>
        )}
        {entries.length === 0 ? (
          <p className="px-5 py-8 text-center text-[14.5px] text-[#6a7384]">
            No time recorded yet. {mine && edit && 'Use “Start work” on the job, or add your time by hand.'}
          </p>
        ) : (
          <ul className="divide-y divide-[#eef1f7]">
            {entries.map(e => (
              <li key={e.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[15px] font-medium tabular-nums">
                    {clockTime(e.startedAt)} – {e.endedAt ? clockTime(e.endedAt) : 'now'}
                    <span className="ml-2 text-[12.5px] font-normal px-2 py-0.5 rounded-full bg-[#ecf0f8] text-[#3d4452]">
                      {TYPES.find(x => x.id === e.entryType)?.label}
                    </span>
                  </div>
                  <div className="text-[13.5px] text-[#6a7384]">
                    {e.breakMinutes ? `${e.breakMinutes} min break` : 'No break'}
                    {e.note ? ` · ${e.note}` : ''}
                    {e.source === 'manual' ? ' · added by hand' : ''}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <b className="tabular-nums text-[15px]">{e.endedAt ? hoursText(e.minutes) : '…'}</b>
                  {edit && (
                    <>
                      <button className="p-2 rounded-md text-[#6a7384] hover:bg-[#ecf0f8]" aria-label="Edit" onClick={() => setEntry(e)}>
                        <Pencil size={15} />
                      </button>
                      {!!e.endedAt && (
                        <button
                          className="p-2 rounded-md text-[#6a7384] hover:bg-[#fdeceb] hover:text-[#a7261b]"
                          aria-label="Remove"
                          onClick={() => act(() => api.deleteTimeEntry(sheet.id, e.id), 'Removed')}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="section-title">2. Job details</h2>
          <span className="text-[13px] text-[#6a7384]">{saved === 'saving' ? 'Saving…' : saved === 'saved' ? 'Saved' : ''}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Location</label>
            <input className="input-field" disabled={!edit} value={extras.location || ''} placeholder={sheet.location || 'e.g. Edmonton, AB'} onChange={e => setX('location', e.target.value)} />
          </div>
          <div>
            <label className="label">Scope</label>
            <input className="input-field" disabled={!edit} value={extras.scope || ''} placeholder={scopeHint || 'e.g. MT'} onChange={e => setX('scope', e.target.value)} />
          </div>
          <div>
            <label className="label">PO #</label>
            <input className="input-field" disabled={!edit} value={extras.po || ''} placeholder={sheet.poNumber || ''} onChange={e => setX('po', e.target.value)} />
          </div>
          <div>
            <label className="label">Technician 2 name (if any)</label>
            <input className="input-field" disabled={!edit} value={extras.tech2Name || ''} onChange={e => setX('tech2Name', e.target.value)} />
          </div>
        </div>
        {sheet.reports && sheet.reports.length > 0 && (
          <div>
            <div className="label">Report # (reports you wrote for this job on this day)</div>
            <div className="flex flex-wrap gap-2">
              {sheet.reports.map(r => (
                <Link
                  key={r.id}
                  to={`/reports/${r.id}`}
                  className="inline-flex items-center gap-2 px-3 min-h-[36px] rounded-lg border text-[14px] hover:bg-[#f8faff]"
                  style={{ borderColor: 'var(--border-inp)' }}
                >
                  {r.reportNumber}
                  <span className="text-[#6a7384]">{getReportTypeName(r.type)}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
        <div className="pt-2">
          <p className="text-[13.5px] text-[#6a7384] mb-2">
            Regular, overtime and travel hours are added to the sheet from your time. Add the truck, consumables and other items below.
          </p>
          {edit ? (
            <RowCards
              idPrefix="eq"
              title="Equipment and consumables"
              rows={equipment}
              blank={() => ({ item: '', qty: '', unit: '', comments: '' })}
              columns={4}
              addLabel="Add item"
              empty="Nothing added. Use a quick add below, or add your own."
              fields={[
                { key: 'item', label: 'Item', cols: 2, placeholder: 'e.g. Truck' },
                { key: 'qty', label: 'Qty', type: 'number' },
                { key: 'unit', label: 'Unit', suggestions: ['Hrs', 'day', 'night', 'CANS', 'km', 'each'] },
                { key: 'comments', label: 'Comments', cols: 4 },
              ]}
              rowTitle={(r, i) => r.item || `Item ${i + 1}`}
              onChange={rows => setX('equipment', rows)}
            />
          ) : (
            equipment.length > 0 && (
              <ul className="text-[14.5px] space-y-1">
                {equipment.map((r, i) => (
                  <li key={i}>
                    {r.item} · {r.qty} {r.unit} {r.comments}
                  </li>
                ))}
              </ul>
            )
          )}
          {edit && (
            <div className="flex flex-wrap gap-2 mt-3">
              {EQUIP_QUICK.filter(q => !equipment.some(r => r.item === q.item)).map(q => (
                <button key={q.item} type="button" className="btn-secondary btn-sm" onClick={() => setX('equipment', [...equipment, { ...q }])}>
                  + {q.item}
                </button>
              ))}
            </div>
          )}
        </div>
        {showRt || rtFilm.length ? (
          <div className="pt-2">
            <p className="text-[13.5px] text-[#6a7384] mb-2">RT film: {RT_NOTES.join('; ')}.</p>
            {edit ? (
              <RowCards
                idPrefix="rt"
                title="RT film"
                rows={rtFilm}
                blank={() => ({ description: '', size: '', amount: '', total: '' })}
                columns={4}
                addLabel="Add film line"
                empty="No film used."
                fields={[
                  { key: 'description', label: 'Description', cols: 4 },
                  { key: 'size', label: 'Size (in.)', type: 'number' },
                  { key: 'amount', label: 'Amount', type: 'number' },
                  { key: 'total', label: 'Total', type: 'number' },
                ]}
                rowTitle={(r, i) => r.description || `Line ${i + 1}`}
                onChange={rows => setX('rtFilm', rows)}
              />
            ) : (
              <ul className="text-[14.5px] space-y-1">
                {rtFilm.map((r, i) => (
                  <li key={i}>
                    {r.description} · {r.size} in. · {r.amount} · {r.total}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          edit && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => setX('rtFilm', [{ description: '', size: '', amount: '', total: '' }])}>
              This was an RT job: add film used
            </button>
          )
        )}
        <Textarea label="Other notes (optional)" rows={2} value={extras.notes || ''} disabled={!edit} onChange={e => setX('notes', e.target.value)} />
      </section>

      <section className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-title">3. Field level hazard assessment</h2>
          <span className="text-[13px] text-[#6a7384]">
            {answered} of {FLHA_ITEMS.length} answered
            {edit && (
              <button
                type="button"
                className="ml-3 text-[#0071fe]"
                onClick={() => setX('flha', Object.fromEntries(FLHA_ITEMS.map(i => [i.key, flha[i.key] || 'NA'])))}
              >
                Mark the rest N/A
              </button>
            )}
          </span>
        </div>
        <div className="rounded-lg border divide-y bg-white" style={{ borderColor: 'var(--border)' }}>
          {FLHA_ITEMS.map(i => (
            <div key={i.key} className="p-3 flex items-center justify-between gap-3">
              <div className="text-[15px]">{i.label}</div>
              <div className="flex gap-1.5 shrink-0">
                {[
                  ['A', 'Applicable'],
                  ['NA', 'N/A'],
                ].map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    disabled={!edit}
                    aria-pressed={flha[i.key] === v}
                    onClick={() => setFlha(i.key, v)}
                    className="px-3 min-h-[40px] rounded-lg border text-[14px]"
                    style={{
                      background: flha[i.key] === v ? (v === 'A' ? '#b45309' : '#0071fe') : '#fff',
                      color: flha[i.key] === v ? '#fff' : 'var(--text-primary)',
                      borderColor: flha[i.key] === v ? 'transparent' : 'var(--border-inp)',
                    }}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        {edit ? (
          <RowCards
            idPrefix="hz"
            title="Tasks and hazards"
            rows={hazards}
            blank={() => ({ task: '', hazard: '', priority: '', plan: '' })}
            columns={4}
            addLabel="Add task"
            empty="List each task, its hazards and how you will control them."
            hint="Identify and prioritize the tasks and hazards, then the plan to eliminate or control them."
            fields={[
              { key: 'task', label: 'Task', cols: 2, placeholder: 'e.g. Enter the site' },
              { key: 'hazard', label: 'Hazards', cols: 2, placeholder: 'e.g. Nearby truck loading area' },
              { key: 'priority', label: 'Priority', placeholder: 'e.g. 3' },
              { key: 'plan', label: 'Plans to eliminate / control', cols: 3, placeholder: 'e.g. Park away from moving trucks' },
            ]}
            rowTitle={(r, i) => r.task || `Task ${i + 1}`}
            onChange={rows => setX('hazards', rows)}
          />
        ) : (
          hazards.length > 0 && (
            <ul className="text-[14.5px] space-y-1">
              {hazards.map((r, i) => (
                <li key={i}>
                  {r.task} · {r.hazard} · {r.priority} · {r.plan}
                </li>
              ))}
            </ul>
          )
        )}
      </section>

      {/* ─── 4. Digital Signature Section ─────────────────────────────────── */}
      <section className="card space-y-5">
        <h2 className="section-title">4. Sign & Authenticate</h2>

        {mine && edit ? (
          <DigitalSignatureBlock
            signatures={techSignatures}
            onChange={handleTechSignaturesChange}
            userName={user?.name || sheet.technicianName || ''}
            userRole={(user?.role === 'admin' ? 'Administrator' : user?.role === 'supervisor' ? 'Supervisor' : 'NDT Technician')}
            userEmail={user?.email || ''}
            userPhone={user?.phone || ''}
            mode="author"
            label="Technician Digital Signature & Stamp"
          />
        ) : (
          <div>
            <div className="label mb-2">Technician Signature & Stamp</div>
            {techSignatures.length > 0 ? (
              <div className="space-y-3">
                {techSignatures.map(sig => {
                  const stampDate = new Date(sig.timestamp).toLocaleString('en-CA', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  return (
                    <div key={sig.id} className="rounded-2xl border border-[#dfe5f0] overflow-hidden bg-white shadow-sm max-w-2xl">
                      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#dfe5f0]">
                        <div className="p-4 flex flex-col justify-between gap-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#0071fe]">Signature</span>
                            <span className="text-[10px] text-[#6a7384] flex items-center gap-1">
                              <Clock size={11} /> {stampDate}
                            </span>
                          </div>
                          <div className="bg-[#f8fafc] border border-[#e2e8f0] rounded-xl p-2.5 flex items-center justify-center min-h-[80px]">
                            <img src={sig.signatureDataUrl} alt="Signature" className="max-h-20 max-w-full object-contain" />
                          </div>
                        </div>
                        <div className="p-4 flex flex-col justify-between bg-[#fcfdff] text-right">
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-[9px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#0071fe]/10 text-[#0071fe]">
                                Verified ID
                              </span>
                              <span className="text-[10px] font-bold uppercase tracking-wider text-[#0071fe]">Digital Stamp</span>
                            </div>
                            <div className="space-y-0.5 text-right">
                              <h4 className="text-sm font-bold text-[#1b1b1b]">{sig.signerName}</h4>
                              <p className="text-xs font-semibold text-[#0071fe]">{sig.signerRole}</p>
                              <p className="text-xs text-[#6a7384] flex items-center justify-end gap-1.5 mt-0.5">
                                <span>{sig.organization}</span>
                              </p>
                              {sig.signerEmail && <p className="text-[11px] text-[#6a7384] flex items-center justify-end gap-1">{sig.signerEmail}</p>}
                            </div>
                          </div>
                          {sig.statement && (
                            <p className="text-[10px] italic text-[#6a7384] border-t border-[#dfe5f0] pt-2 mt-3 text-right">
                              "{sig.statement}"
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : sheet.technicianSignature ? (
              <img src={sheet.technicianSignature} alt="Technician signature" className="h-16 object-contain" />
            ) : (
              <p className="text-[14.5px] text-[#6a7384]">Not signed.</p>
            )}
          </div>
        )}

        {(edit || crew.length > 0) && (
          <div className="pt-4" style={{ borderTop: '1px solid var(--border)' }}>
            {edit ? (
              <RowCards
                idPrefix="crew"
                title="Other workers on site (sign on the printed sheet)"
                rows={crew}
                blank={() => ({ name: '', initials: '' })}
                columns={2}
                addLabel="Add worker"
                empty="Only you on site? Leave this empty."
                fields={[{ key: 'name', label: 'Worker name' }, { key: 'initials', label: 'Initials' }]}
                rowTitle={(r, i) => r.name || `Worker ${i + 1}`}
                onChange={rows => setX('crew', rows.map(r => (r.name && !r.initials ? { ...r, initials: initialsOf(r.name) } : r)))}
              />
            ) : (
              <ul className="text-[14.5px]">{crew.map((r, i) => <li key={i}>{r.name} ({r.initials})</li>)}</ul>
            )}
          </div>
        )}

        <div className="pt-4" style={{ borderTop: '1px solid var(--border)' }}>
          <div className="label">Client representative (optional)</div>
          <input
            className="input-field mb-3 sm:max-w-sm"
            placeholder="Name"
            disabled={!edit}
            value={repName}
            onChange={e => {
              dirty.current = true;
              setRepName(e.target.value);
            }}
          />
          {edit ? (
            <SignatureInput
              label="Client signature"
              value={sheet.clientSignature || null}
              canSave={false}
              signerName={repName}
              signerRole="Client Representative"
              organization={sheet.clientName || ''}
              onChange={png =>
                act(
                  () => api.updateTimesheet(sheet.id, { clientSignature: png, clientRepName: repName }),
                  png ? 'Client signature saved' : 'Removed'
                )
              }
              hint="Hand the device to the client representative to sign or stamp on site."
            />
          ) : (
            sheet.clientSignature && <img src={sheet.clientSignature} alt="Client signature" className="h-14 object-contain" />
          )}
        </div>
      </section>

      {mine && edit && (
        <div
          className="fixed left-0 right-0 bottom-0 z-20 bg-white px-4 py-3 flex items-center justify-between gap-3 lg:pl-[280px]"
          style={{ borderTop: '1px solid var(--border)' }}
        >
          <span className="text-[14px] text-[#3d4452] hidden sm:block">
            {!hasTime
              ? 'Record your time to continue.'
              : !signed
              ? 'Add your digital signature, then submit.'
              : answered < FLHA_ITEMS.length && !hazards.length
              ? 'Ready to submit. Tip: the hazard assessment is not filled in.'
              : 'Ready to submit.'}
          </span>
          <button className="btn-primary !min-h-[46px] ml-auto" disabled={busy || !hasTime || !signed || !!running} onClick={submit}>
            {busy ? <Spinner size="sm" /> : <Send size={16} />}
            Submit for approval
          </button>
        </div>
      )}

      {entry && <EntryModal sheet={sheet} entry={entry === 'new' ? null : entry} onClose={() => setEntry(null)} onSaved={() => { setEntry(null); load(); }} />}
      <EndWorkModal isOpen={ending} onClose={() => setEnding(false)} />
      <Modal isOpen={reject} onClose={() => setReject(false)} title="Send back" size="md">
        <div className="p-6 space-y-4">
          <Textarea label="What needs to change?" value={comment} onChange={e => setComment(e.target.value)} placeholder="The technician will see this message." />
          <div className="flex justify-end gap-3">
            <button className="btn-secondary" onClick={() => setReject(false)}>Cancel</button>
            <button
              className="btn-primary"
              onClick={() => {
                setReject(false);
                act(() => api.rejectTimesheet(sheet.id, comment), 'Sent back to the technician');
              }}
            >
              Send back
            </button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog
        isOpen={del}
        onClose={() => setDel(false)}
        danger
        title="Delete this timesheet?"
        message="This permanently removes the timesheet and all the time on it."
        confirmLabel="Delete"
        onConfirm={async () => {
          try {
            await api.deleteTimesheet(sheet.id);
            showToast('Timesheet deleted');
            nav('/timesheets');
          } catch (e: any) {
            showToast(e.message, 'error');
          }
        }}
      />
    </div>
  );
}