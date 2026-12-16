import React from 'react';
import { Company, useCompany, ReportLogo, Heading, FORM_CODES, INK, MUTE, BLUE, HAIR, TINT, FAINT, FONT, PAGE_W, PAGE_H, MX, str, dateText } from './ReportPreview';
import { FLHA_ITEMS, RT_NOTES, initialsOf } from '../lib/flha';
import { clockTime, decimalHours, hoursText } from '../utils/helpers';
import type { Timesheet } from '../types';

/** Printed timesheet: one letter page in the same style as the inspection reports. */
const TYPE = { work: 'Work', travel: 'Travel', standby: 'Standby' } as Record<string, string>;
const hrs = (m: number) => `${decimalHours(m)} h`;

function Header({ c, s }: { c: Company; s: Timesheet }) {
  const meta: [string, string][] = [['Field timesheet no.', s.sheetNumber], ['Date', dateText(s.workDate)], ['Template', FORM_CODES.TS.replace('Template ', '')]];
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24 }}>
        <ReportLogo name={c.name} height={34} />
        <div style={{ fontSize: 8, color: MUTE, lineHeight: 1.6, textAlign: 'right' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: BLUE, lineHeight: 1.3, marginBottom: 2 }}>{c.name || 'Vingrity NDT & Technical Inc.'}</div>
          {c.address && <div>{c.address}</div>}<div>{[c.phone, c.email, c.website].filter(Boolean).join('  ·  ')}</div>
        </div>
      </div>
      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 24, borderTop: `2px solid ${BLUE}`, paddingTop: 11 }}>
        <div>
          <div style={{ fontSize: 17, letterSpacing: '-0.01em', lineHeight: 1.15 }}>Field Timesheet</div>
          {s.status !== 'approved' && <div style={{ marginTop: 5, fontSize: 8, letterSpacing: '0.8px', textTransform: 'uppercase', color: '#85540a' }}>{s.status === 'pending_review' ? 'Pending approval' : 'Draft, not approved'}</div>}
        </div>
        <div style={{ display: 'flex', gap: 22 }}>{meta.map(([l, v]) => <div key={l}><div style={{ fontSize: 8, color: MUTE, marginBottom: 1.5 }}>{l}</div><div style={{ fontSize: 9.5 }}>{v || '—'}</div></div>)}</div>
      </div>
    </div>
  );
}

const TD: React.CSSProperties = { border: `1px solid ${HAIR}`, padding: '2.5px 5px', fontSize: 8.5, lineHeight: 1.3, verticalAlign: 'middle', overflowWrap: 'anywhere' };
const TH: React.CSSProperties = { ...TD, background: TINT, color: MUTE, fontWeight: 500, fontSize: 8, textAlign: 'left' };

function Tbl({ head, rows, widths, center = [], min = 0 }: { head: string[]; rows: React.ReactNode[][]; widths?: string[]; center?: number[]; min?: number }) {
  const padded = [...rows]; while (padded.length < min) padded.push(head.map(() => ''));
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
      <thead><tr>{head.map((h, i) => <th key={i} style={{ ...TH, width: widths?.[i], textAlign: center.includes(i) ? 'center' : 'left' }}>{h}</th>)}</tr></thead>
      <tbody>{padded.map((r, i) => <tr key={i} style={{ height: 16 }}>{r.map((v, j) => <td key={j} style={{ ...TD, textAlign: center.includes(j) ? 'center' : 'left' }}>{v}</td>)}</tr>)}</tbody>
    </table>
  );
}

export function TimesheetPreview({ sheet: s, onReady }: { sheet: Timesheet; onReady?: () => void }) {
  const c = useCompany();
  React.useEffect(() => { if (!onReady) return; (async () => { try { await (document as any).fonts?.ready; } catch { /* ignore */ } await new Promise(r => setTimeout(r, 300)); onReady(); })(); }, [onReady, c]);
  const d: Record<string, any> = s.data || {}; const t = s.totals; const entries = (s.entries || []).filter(e => e.endedAt);
  const types = Array.from(new Set((s.reports || []).map(r => r.type)));
  const scope = str(d.scope) || types.join(', ');
  const list = (k: string): Record<string, string>[] => (Array.isArray(d[k]) ? d[k] : []);
  const flha: Record<string, string> = d.flha || {};
  const manhour: React.ReactNode[][] = [
    ['Reg. Hours', decimalHours(t.regularMinutes), 'Hrs', scope],
    ...(t.overtimeMinutes > 0 ? [['Overtime Hours', decimalHours(t.overtimeMinutes), 'Hrs', `after ${t.otAfterHours} h`]] : []),
    ...(t.travelMinutes > 0 ? [['Travel', decimalHours(t.travelMinutes), 'Hrs', '']] : []),
    ...(t.standbyMinutes > 0 ? [['Standby', decimalHours(t.standbyMinutes), 'Hrs', '']] : []),
    ...list('equipment').map(r => [r.item, r.qty, r.unit, r.comments]),
  ];
  const rt = list('rtFilm');
  const tech = str(s.technicianName); const half = FLHA_ITEMS.length / 2;
  const mark = (k: string) => (flha[k] === 'A' ? 'Applicable' : flha[k] === 'NA' ? 'N/A' : '');
  const crew = list('crew').filter(r => r.name);
  const sig = (img?: string | null) => (img ? <img src={img} alt="" style={{ maxHeight: 26, maxWidth: 130, objectFit: 'contain', display: 'block' }} /> : null);
  const hazards = list('hazards');
  return (
    <div className="report-page" style={{ width: PAGE_W, height: PAGE_H, background: '#fff', position: 'relative', boxSizing: 'border-box', padding: `32px ${MX}px 62px`, boxShadow: '0 1px 4px rgba(27,27,27,.12)', overflow: 'hidden', fontFamily: FONT, color: INK, fontSize: 10 }}>
      <Header c={c} s={s} />
      <div style={{ marginTop: 12 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          <tbody>
            {[[['Client', str(s.clientName)], ['Job #', str(s.jobNumber)]], [['Location', str(d.location) || str(s.location)], ['PO#', str(d.po) || str(s.poNumber)]], [['Scope', scope], ['Report #', (s.reports || []).map(r => r.reportNumber).join(', ')]], [['Technician 1 Name', tech], ['Technician 2 Name', str(d.tech2Name)]]].map((row, i) => (
              <tr key={i}>{row.map(([l, v], j) => <React.Fragment key={j}><th style={{ ...TH, width: '15%' }}>{l}</th><td style={{ ...TD, width: '35%' }}>{v}</td></React.Fragment>)}</tr>))}
          </tbody>
        </table>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 4 }}>
          <div><Heading>Equipment and manhour</Heading><Tbl head={['Item', 'Qty', 'Unit', 'Comments']} widths={['34%', '14%', '16%', '36%']} center={[1, 2]} rows={manhour} min={6} /></div>
          <div><Heading>RT film (if applicable)</Heading>
            <div style={{ fontSize: 7.5, color: MUTE, lineHeight: 1.45, marginBottom: 3 }}>Note: {RT_NOTES.join('; ')}</div>
            <Tbl head={['Description', 'Size (in.)', 'Amount', 'Total']} widths={['46%', '18%', '18%', '18%']} center={[1, 2, 3]} rows={rt.map(r => [r.description, r.size, r.amount, r.total])} min={5} />
          </div>
        </div>

        <Heading>Time recorded</Heading>
        <Tbl head={['Type', 'Start', 'End', 'Break', 'Hours', 'Notes']} widths={['12%', '14%', '14%', '12%', '12%', '36%']} center={[4]}
          rows={entries.map(e => [TYPE[e.entryType], clockTime(e.startedAt), clockTime(e.endedAt), e.breakMinutes ? `${e.breakMinutes} min` : '—', hrs(e.minutes || 0), str(e.note)])} min={1} />
        <div style={{ fontSize: 8, color: MUTE, marginTop: 3 }}>Total {hrs(t.totalMinutes)} ({hoursText(t.totalMinutes)}){t.overtimeMinutes > 0 ? `, overtime after ${t.otAfterHours} h` : ''}</div>

        <Heading>Field level hazard assessment</Heading>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {[FLHA_ITEMS.slice(0, half), FLHA_ITEMS.slice(half)].map((col, ci) => (
            <Tbl key={ci} head={['Item', 'Applicable or N/A?']} widths={['66%', '34%']} center={[1]} rows={col.map(i => [i.label, mark(i.key)])} />))}
        </div>
        <div style={{ marginTop: 6 }}>
          <Tbl head={['Tasks', 'Hazards', 'Priority', 'Plans to eliminate / control']} widths={['24%', '30%', '10%', '36%']} center={[2]} rows={hazards.map(r => [r.task, r.hazard, r.priority, r.plan])} min={4} />
        </div>

        <div style={{ fontSize: 8, color: MUTE, margin: '8px 0 3px' }}>Please print and sign below prior to starting work, and then initial when task is completed or at the end of shift</div>
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          <thead><tr>{['Worker name', 'Signature', 'Initial'].map((h, i) => <th key={h} style={{ ...TH, width: ['45%', '40%', '15%'][i] }}>{h}</th>)}</tr></thead>
          <tbody>
            <tr style={{ height: 30 }}><td style={TD}>{tech}</td><td style={TD}>{sig(s.technicianSignature)}</td><td style={{ ...TD, textAlign: 'center' }}>{initialsOf(tech)}</td></tr>
            {crew.slice(0, 3).map((r, i) => <tr key={i} style={{ height: 26 }}><td style={TD}>{r.name}</td><td style={TD} /><td style={{ ...TD, textAlign: 'center' }}>{r.initials}</td></tr>)}
          </tbody>
        </table>

        <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1.3fr 0.8fr', gap: 18, marginTop: 12, alignItems: 'end' }}>
          {[['Client representative: name', str(s.clientRepName), null], ['Signature', '', s.clientSignature], ['Date', s.clientSignedAt ? dateText(String(s.clientSignedAt).slice(0, 10)) : '', null]].map(([l, v, img]) => (
            <div key={String(l)}><div style={{ height: 28, borderBottom: `1px solid ${INK}`, display: 'flex', alignItems: 'flex-end', fontSize: 9.5, paddingBottom: 2 }}>{img ? sig(img as string) : v as string}</div><div style={{ fontSize: 8, color: MUTE, marginTop: 2 }}>{l as string}</div></div>))}
        </div>
        {(s.approvedAt || str(d.notes)) && <div style={{ fontSize: 8, color: MUTE, marginTop: 8, lineHeight: 1.5 }}>{str(d.notes) && <div>Notes: {str(d.notes)}</div>}{s.approvedAt && <div>Approved by {str(s.approverName) || 'a supervisor'} on {dateText(String(s.approvedAt).slice(0, 10))}</div>}</div>}
      </div>
      <div style={{ position: 'absolute', left: MX, right: MX, bottom: 20 }}>
        {c.disclaimer && <div style={{ fontSize: 7, color: MUTE, lineHeight: 1.45, marginBottom: 5 }}>{c.disclaimer}</div>}
        <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `1px solid ${HAIR}`, paddingTop: 5, fontSize: 7.5, color: MUTE }}><span>{s.sheetNumber}</span><span>{c.name}  ·  {FORM_CODES.TS}</span><span>Page 1 of 1</span></div>
      </div>
    </div>
  );
}
