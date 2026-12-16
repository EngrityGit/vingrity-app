import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Play, Square, FileText } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { clockIn, clockOut, useShift, useNow, timerText, EntryKind } from '../lib/shift';
import { Modal, Badge, showToast, Spinner } from './ui';
import { clockTime, hoursText, getStatusColor, statusLabel, formatDate, toLocalDate, toLocalTime } from '../utils/helpers';

const KIND_LABEL: Record<EntryKind, string> = { work: 'Work', travel: 'Travel', standby: 'Standby' };

/** Small pill in the top bar while the technician is on the clock. */
export function ClockChip() {
  const active = useShift(s => s.active); const now = useNow();
  if (!active) return null;
  return (
    <Link to={`/jobs/${active.jobId}`} className="inline-flex items-center gap-2 px-3 min-h-[34px] rounded-full text-[13px] font-medium border bg-[#e8f5ec] text-[#13663a] border-[#cbe8d5]" aria-label={`On the clock for ${active.jobNumber}`}>
      <span className="w-2 h-2 rounded-full bg-[#1fa75a] animate-pulse" /><span className="tabular-nums">{timerText(active.startedAt, now)}</span><span className="hidden sm:inline text-[#3d4452]">· {active.jobNumber}</span>
    </Link>
  );
}

/** Asks when the work ended and for how long they stopped, then closes the shift and opens the timesheet. */
export function EndWorkModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const active = useShift(s => s.active); const nav = useNavigate();
  const [end, setEnd] = useState(''); const [brk, setBrk] = useState(0); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (isOpen) { const n = new Date(); setEnd(`${toLocalDate(n)}T${toLocalTime(n)}`); setBrk(0); setNote(''); } }, [isOpen]);
  if (!active) return null;
  const endDate = new Date(end); const mins = Math.round((+endDate - +new Date(active.startedAt)) / 60000);
  const bad = !end || isNaN(+endDate) ? 'Enter the end time' : mins <= 0 ? 'The end time must be after you started' : mins > 24 * 60 ? 'That is longer than 24 hours. Set the time you actually finished.' : brk >= mins ? 'The break is as long as the whole shift' : '';
  const go = async () => {
    setBusy(true);
    try {
      const sheetId = await clockOut({ endedAt: endDate.toISOString(), breakMinutes: brk, note: note.trim() });
      onClose();
      if (sheetId) { showToast('Work ended. Now check your timesheet.'); nav(`/timesheets/${sheetId}`); }
      else { showToast('Saved on this device. It will upload when you are back online.', 'info'); nav('/timesheets'); }
    } catch (e: any) { showToast(e.message, 'error'); }
    setBusy(false);
  };
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="End work" size="md">
      <div className="p-6 space-y-5">
        <p className="text-[15px] text-[#3d4452]">{active.jobNumber} · {active.jobTitle}. Started {clockTime(active.startedAt)}.</p>
        <div><label className="label">Finished at</label><input type="datetime-local" className="input-field" value={end} onChange={e => setEnd(e.target.value)} /></div>
        <div>
          <label className="label">Unpaid break</label>
          <div className="flex flex-wrap gap-2">{[0, 15, 30, 45, 60].map(m => <button key={m} type="button" onClick={() => setBrk(m)} aria-pressed={brk === m}
            className="px-3.5 min-h-[40px] rounded-lg text-[14.5px] border" style={{ background: brk === m ? '#0071fe' : '#fff', color: brk === m ? '#fff' : 'var(--text-primary)', borderColor: brk === m ? '#0071fe' : 'var(--border-inp)' }}>{m === 0 ? 'None' : `${m} min`}</button>)}</div>
        </div>
        <div><label className="label">What did you do? (optional)</label><textarea rows={2} className="input-field resize-y" value={note} onChange={e => setNote(e.target.value)} placeholder="For example: MT on welds WE-05-169 to 176" /></div>
        <div className="rounded-lg bg-[#f4f7fc] px-4 py-3 text-[15px] flex items-center justify-between"><span className="text-[#3d4452]">Time to record</span><b className="tabular-nums">{bad ? '—' : hoursText(mins - brk)}</b></div>
        {bad && <p className="text-[14px] text-[#a7261b]">{bad}</p>}
        <div className="flex justify-end gap-3"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!!bad || busy} onClick={go}>{busy ? <Spinner size="sm" /> : <Square size={15} />}End work</button></div>
      </div>
    </Modal>
  );
}

/** Card on the job page: start and stop work, and see this job's timesheets. */
export function ClockPanel({ job }: { job: { id: string; jobNumber: string; title: string; clientName?: string; status: string } }) {
  const { user } = useAuthStore(); const nav = useNavigate();
  const active = useShift(s => s.active); const now = useNow();
  const [kind, setKind] = useState<EntryKind>('work'); const [ending, setEnding] = useState(false); const [busy, setBusy] = useState(false);
  const [sheets, setSheets] = useState<any[] | null>(null);
  const manager = user?.role === 'admin' || user?.role === 'supervisor';
  useEffect(() => { api.getTimesheets({ jobId: job.id }).then(setSheets).catch(() => setSheets([])); }, [job.id, active?.clientRef]);
  if (user?.role === 'viewer' || job.status === 'archived') return null;

  const here = active?.jobId === job.id;
  const start = async () => { setBusy(true); try { await clockIn(job, kind); showToast(`Clock started${kind === 'work' ? '' : ' (' + KIND_LABEL[kind].toLowerCase() + ')'}`); } catch (e: any) { showToast(e.message, 'error'); } setBusy(false); };
  const today = async () => { try { const r = await api.createTimesheet(job.id, toLocalDate()); nav(`/timesheets/${r.id}`); } catch (e: any) { showToast(e.message, 'error'); } };

  return (
    <section className="card">
      <div className="flex items-center justify-between mb-3"><h2 className="section-title">Time on this job</h2><Link className="text-[14px] text-[#0071fe]" to={`/timesheets?jobId=${job.id}`}>All timesheets</Link></div>
      {here ? (
        <div className="rounded-lg p-4 bg-[#eefaf2] border border-[#cbe8d5]">
          <div className="flex items-center gap-2 text-[14px] text-[#13663a]"><span className="w-2 h-2 rounded-full bg-[#1fa75a] animate-pulse" />On the clock · {KIND_LABEL[active!.entryType]} · started {clockTime(active!.startedAt)}</div>
          <div className="text-[40px] leading-tight font-semibold tabular-nums my-1">{timerText(active!.startedAt, now)}</div>
          {!active!.synced && <p className="text-[13px] text-[#85540a] mb-2">Saved on this device. It will upload when you have a connection.</p>}
          <button className="btn-primary !min-h-[48px] w-full sm:w-auto" onClick={() => setEnding(true)}><Square size={16} />End work</button>
        </div>
      ) : active ? (
        <div className="rounded-lg p-4 bg-[#fff8ea] border border-[#f7e0b4] text-[14.5px] text-[#85540a]">You are on the clock for <Link className="underline font-medium" to={`/jobs/${active.jobId}`}>{active.jobNumber}</Link>. End that first to start this job.</div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-primary !min-h-[48px] flex-1 sm:flex-none sm:min-w-[170px]" disabled={busy} onClick={start}>{busy ? <Spinner size="sm" /> : <Play size={16} />}Start work</button>
          <select aria-label="Type of time" className="input-field !w-auto" value={kind} onChange={e => setKind(e.target.value as EntryKind)}>{(Object.keys(KIND_LABEL) as EntryKind[]).map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
          <button className="btn-ghost" onClick={today}><FileText size={15} />Open today's timesheet</button>
        </div>
      )}
      {sheets && sheets.length > 0 && (
        <ul className="mt-4 divide-y divide-[#eef1f7]">
          {sheets.slice(0, 5).map(s => (
            <li key={s.id}><Link to={`/timesheets/${s.id}`} className="py-2.5 flex items-center justify-between gap-3 hover:bg-[#f8faff] -mx-2 px-2 rounded">
              <span className="text-[14.5px]"><span className="font-medium">{formatDate(s.workDate)}</span>{manager && <span className="text-[#6a7384]"> · {s.technicianName}</span>}</span>
              <span className="flex items-center gap-3"><span className="text-[14px] tabular-nums text-[#3d4452]">{hoursText(s.totals.totalMinutes)}</span><Badge className={getStatusColor(s.status)}>{statusLabel(s.status)}</Badge></span>
            </Link></li>))}
        </ul>)}
      <EndWorkModal isOpen={ending} onClose={() => setEnding(false)} />
    </section>
  );
}
