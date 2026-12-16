import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { usedRows, stats, fmt, rangeText, dftCheck, envCheck, DFT_KEYS, has, unitOf, numbered, tpiHours, CHECKLIST, ENV_LIMITS_DEFAULT } from '../lib/coating';

/** Form codes printed in the footer, as on the company's paper forms. */
export const FORM_CODES: Record<string, string> = { CI: 'EG-QC-02A Rev 1', TPI: 'EIS/EVI/01 Rev 3', TS: 'Template Rev 2.0' };

/**
 * Vingrity NDT — report renderer (letter portrait, 816 × 1056 px).
 * Content is measured and flowed across pages, so results start on page 1 and only
 * continue onto the next page when they have to. Regular weight throughout; only section
 * headings are weighted. Brand blue is used for headings and rules.
 */

export interface ReportPreviewProps { type: string; data: Record<string, unknown>; attachments?: Attachment[]; onReady?: () => void; }
interface Attachment { id: string; url: string; originalName?: string; mimetype?: string; caption?: string; clientRef?: string | null }
type Row = Record<string, unknown>;

export const INK = '#1b1b1b', MUTE = '#667085', BLUE = '#0071fe', HAIR = '#dfe5f0', TINT = '#f4f7fc', FAINT = '#a3abbb';
export const FONT = "'Plus Jakarta Sans', Arial, Helvetica, sans-serif";
export const PAGE_W = 816, PAGE_H = 1056, MX = 44, TOP = 32, BOTTOM = 72, CONTENT_W = PAGE_W - MX * 2;

export const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
export const dateText = (v: unknown) => {
  const s = str(v); const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' }).replace(',', '') : s;
};

// ─── company profile (cached) ────────────────────────────────────────────────
export interface Company { name: string; address: string; phone: string; email: string; website: string; certifications?: string; disclaimer?: string }
const FALLBACK: Company = { name: 'Vingrity NDT & Technical Inc.', address: '', phone: '', email: '', website: '', certifications: '', disclaimer: '' };
let companyCache: Company | null = null;
export function useCompany(): Company {
  const [c, setC] = useState<Company>(companyCache || FALLBACK);
  useEffect(() => { if (!companyCache) api.publicCompany().then((x: Company) => { companyCache = { ...FALLBACK, ...x }; setC(companyCache); }).catch(() => {}); }, []);
  return c;
}

export function ReportLogo({ name, height }: { name: string; height: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span style={{ fontSize: height * 0.62, fontWeight: 600, letterSpacing: '-0.01em' }}>{name}</span>;
  return <img src="/logo.svg" alt={name} onError={() => setFailed(true)} style={{ height, width: 'auto', maxWidth: 230, display: 'block' }} />;
}

// ─── small pieces ────────────────────────────────────────────────────────────
/** Builds the data the template needs, including both signatures, from a report returned by the server. */
export function previewData(report: any): Record<string, unknown> {
  const d: Record<string, unknown> = { ...(report.data || {}), reportNumber: report.reportNumber, jobNumber: report.data?.jobNumber || report.jobNumber, reportStatus: report.status };
  if (report.technicianSignature) d.authorSignatures = [{ signatureDataUrl: report.technicianSignature, signerName: report.technicianName, timestamp: report.technicianSignedAt }];
  if (report.supervisorSignature) d.reviewerSignatures = [{ signatureDataUrl: report.supervisorSignature, signerName: report.supervisorName, timestamp: report.supervisorSignedAt }];
  return d;
}

const titleOf = (type: string, d: Row) => (type === 'UT' && d.utVariant === 'rail' ? 'Rail Weld Ultrasonic Examination' : TITLES[type] || 'Examination');
/** 2026-10-04 -> 04-OCT/2026 */
const railDate = (v: unknown) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(v)); return m ? `${m[3]}-${['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][+m[2] - 1]}/${m[1]}` : str(v); };

const TITLES: Record<string, string> = { MT: 'Magnetic Particle Examination', PT: 'Liquid Penetrant Examination', UT: 'Ultrasonic Examination', VT: 'Visual Examination', RT: 'Radiographic Examination', CI: 'Field Coating Inspection', TPI: 'Third Party Inspection' };

export function Heading({ children, first }: { children: React.ReactNode; first?: boolean }) {
  return <div style={{ fontSize: 8.5, letterSpacing: '1.1px', textTransform: 'uppercase', fontWeight: 600, color: BLUE, borderBottom: `1px solid ${HAIR}`, paddingBottom: 4, margin: `${first ? 0 : 14}px 0 7px` }}>{children}</div>;
}

export type Field = [label: string, value: string, span?: number];
export function Fields({ items, cols = 4 }: { items: Field[]; cols?: number }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, columnGap: 18, rowGap: 7 }}>
      {items.map(([l, v, span], i) => (
        <div key={`${l}${i}`} style={{ gridColumn: span ? `span ${span}` : undefined, minWidth: 0 }}>
          <div style={{ fontSize: 8, color: MUTE, letterSpacing: '0.2px', marginBottom: 1.5 }}>{l}</div>
          <div style={{ fontSize: 9.5, lineHeight: 1.35, color: v ? INK : FAINT, overflowWrap: 'anywhere' }}>{v || '—'}</div>
        </div>
      ))}
    </div>
  );
}

export function Para({ text }: { text: string }) {
  return <div style={{ fontSize: 9.5, lineHeight: 1.55, whiteSpace: 'pre-wrap', color: text ? INK : FAINT }}>{text || '—'}</div>;
}

function Header({ c, type, d }: { c: Company; type: string; d: Row; first?: boolean }) {
  const meta: [string, string][] = [['Report no.', str(d.reportNumber)], ['Job no.', str(d.jobNumber)], ['Date', dateText(d.examinationDate)]];
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24 }}>
        <ReportLogo name={c.name} height={34} />
        <div style={{ fontSize: 8, color: MUTE, lineHeight: 1.6, textAlign: 'right' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: BLUE, lineHeight: 1.3, marginBottom: 2 }}>
            {c.name || 'Vingrity NDT & Technical Inc.'}
          </div>
          {c.address && <div>{c.address}</div>}
          <div>{[c.phone, c.email, c.website].filter(Boolean).join('  ·  ')}</div>
          {c.certifications && <div>{c.certifications}</div>}
        </div>
      </div>
      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 24, borderTop: `2px solid ${BLUE}`, paddingTop: 11 }}>
        <div>
          <div style={{ fontSize: 17, letterSpacing: '-0.01em', lineHeight: 1.15 }}>{titleOf(type, d)} Report</div>
          {(type === 'CI' || type === 'TPI') && (str(d.project) || str(d.location)) && <div style={{ marginTop: 3, fontSize: 8.5, color: MUTE }}>{[str(d.project), str(d.location)].filter(Boolean).join(' — ')}</div>}
          {str(d.reportStatus) && str(d.reportStatus) !== 'approved' && <div style={{ marginTop: 5, fontSize: 8, letterSpacing: '0.8px', textTransform: 'uppercase', color: '#85540a' }}>{str(d.reportStatus) === 'pending_review' ? 'Pending approval' : 'Draft, not approved'}</div>}
        </div>
        <div style={{ display: 'flex', gap: 22 }}>
          {meta.map(([l, v]) => (<div key={l}><div style={{ fontSize: 8, color: MUTE, marginBottom: 1.5 }}>{l}</div><div style={{ fontSize: 9.5 }}>{v || '—'}</div></div>))}
        </div>
      </div>
    </div>
  );
}

export function Footer({ c, d, page, total, form }: { c: Company; d: Row; page: number; total: number; form?: string }) {
  return (
    <div style={{ position: 'absolute', left: MX, right: MX, bottom: 20 }}>
      {c.disclaimer && <div style={{ fontSize: 7, color: MUTE, lineHeight: 1.45, marginBottom: 5 }}>{c.disclaimer}</div>}
      <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `1px solid ${HAIR}`, paddingTop: 5, fontSize: 7.5, color: MUTE }}>
        <span>{str(d.reportNumber)}</span><span>{c.name}{form ? `  ·  Form ${form}` : ''}</span><span>Page {page} of {total}</span>
      </div>
    </div>
  );
}

// ─── data definitions ────────────────────────────────────────────────────────
type Def = [label: string, key: string, span?: number];
const DETAILS: Record<string, { title: string; fields: Def[]; after?: boolean }[]> = {
  MT: [
    { title: 'Magnetizing equipment', fields: [['Equipment', 'magnetizingEquip'], ['Model', 'magnetizingModel'], ['Serial no.', 'magnetizingSN'], ['Technique', 'technique'], ['Current', 'current'], ['Demagnetize', 'demagnetizeReq'], ['Lift test verified', 'liftTestVerified'], ['Cal. weight', 'calWeight'], ['Cal. weight S/N', 'calWeightSN'], ['Tnom (mm)', 'tnom']] },
    { title: 'Lighting', fields: [['UV light', 'uvLightMfr'], ['UV model', 'uvLightModel'], ['UV serial no.', 'uvLightSN'], ['UV cal. due', 'uvLightCalDue'], ['Light meter', 'lightMtrMfr'], ['Meter model', 'lightMtrModel'], ['Meter serial no.', 'lightMtrSN'], ['Meter cal. due', 'lightMtrCalDue'], ['Black light before (µW/cm²)', 'blackLightBefore'], ['Black light after (µW/cm²)', 'blackLightAfter'], ['White light background (fc)', 'whiteLightBg']] },
    { title: 'Test medium and surface', fields: [['Medium type', 'testMediumType'], ['Manufacturer / batch', 'testMediumMfr'], ['Suspension', 'suspension'], ['Powder colour', 'powderColour'], ['Material', 'material'], ['Surface condition', 'surfaceCondition']] },
  ],
  PT: [
    { title: 'Surface preparation', fields: [['Preparation', 'surfacePrep'], ['Surface temp. (°C)', 'surfaceTemp'], ['Contaminants', 'surfaceContaminants'], ['Comments', 'surfacePrepComments', 2]] },
    { title: 'Penetrant method and materials', fields: [['Method', 'method'], ['Method type', 'methodType'], ['Family / brand', 'familyBrand'], ['Developer type', 'developerType'], ['Penetrant no.', 'penetrantNo'], ['Developer no.', 'developerNo'], ['Remover no.', 'penetrantRemoverNo'], ['Solvent', 'solvent'], ['Cleaning product', 'cleaningProduct']] },
    { title: 'Light equipment', fields: [['White light equipment', 'whiteLightEquip'], ['Serial no.', 'whiteLightSN'], ['Over 100 fc at surface', 'isOver100fc'], ['Ambient light (fc)', 'ambientLight'], ['Black light equipment', 'blackLightEquip'], ['Serial no.', 'blackLightSN'], ['Output over 1000 µW/cm²', 'outputOver1000'], ['Under 2 fc fluorescent', 'lessThan2fc']] },
  ],
  UT: [{ title: 'Ultrasonic equipment', fields: [['Instrument', 'equipMfr'], ['Model', 'equipModel'], ['Serial no.', 'equipSN'], ['Instrument cal. due', 'equipCalDue'], ['Probe type', 'probeType'], ['Probe frequency', 'probeFreq'], ['Probe serial no.', 'probeSN'], ['Cable type', 'cableType'], ['Cable length', 'cableLength'], ['Couplant', 'couplingAgent'], ['Couplant manufacturer', 'couplantMfr'], ['Couplant batch', 'couplantBatch'], ['Material spec.', 'materialSpec'], ['Test surface condition', 'surfaceCondition'], ['Test surface temp.', 'testSurfaceTemp'], ['Nominal thickness', 'thickness']] }],
  VT: [{ title: 'Examination setup', fields: [['Lighting equipment', 'lightingEquip'], ['Light level (fc)', 'lightLevel'], ['Surface condition', 'surfaceCondition'], ['Method', 'method'], ['Examination distance', 'examDistance'], ['Examination angle', 'examAngle'], ['Vision check', 'visionCheck']] }],
};

interface Col { label: string; w: string }
interface ResultSet { title: string; cols: Col[]; rows: Row[]; get: (r: Row) => unknown[]; dense?: boolean; middle?: boolean }
const R: Col = { label: 'Result', w: '9%' };
const C = (w: string): Col => ({ label: 'Comments', w });
function RailImage({ url }: { url?: string }) {
  return (
    <div style={{ height: 150, display: 'flex', alignItems: 'center', justifyContent: 'center', background: TINT, border: `1px solid ${HAIR}` }}>
      {url ? <img src={url} alt="" style={{ maxWidth: '100%', maxHeight: 150, objectFit: 'contain', display: 'block' }} /> : <span style={{ fontSize: 8.5, color: FAINT }}>No photo</span>}
    </div>
  );
}
function RailResultCell({ r }: { r: Row }) {
  const res = str(r.acceptReject); const reject = /^reject/i.test(res);
  return (
    <div style={{ textAlign: 'center', lineHeight: 1.7 }}>
      <div>{r.date ? `(${railDate(r.date)})` : ''}</div>
      <div style={{ color: reject ? '#b42318' : INK, fontWeight: reject ? 600 : 400 }}>{res ? `UT ${res}` : ''}</div>
      {reject && str(r.comments) && <div style={{ fontSize: 8, color: MUTE, lineHeight: 1.35, marginTop: 3 }}>{str(r.comments)}</div>}
    </div>
  );
}

const timeText = (v: unknown) => { const x = new Date(str(v)); return isNaN(+x) ? str(v) : x.toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(',', ''); };

function resultSets(type: string, d: Row, attachments: Attachment[] = []): ResultSet[] {
  const rows = (k: string) => ((d[k] as Row[]) || []).filter(r => Object.values(r).some(v => str(v).trim()));
  if (type === 'UT' && d.utVariant === 'rail') {
    const byRef = new Map(attachments.filter(a => a.clientRef).map(a => [a.clientRef as string, a.url]));
    return [{ title: 'Examination results', middle: true, rows: rows('railRows'),
      get: r => [str(r.weldId), str(r.techInitials), <RailImage url={byRef.get(str(r.photoRef))} />, <RailResultCell r={r} />],
      cols: [{ label: 'Weld ID', w: '18%' }, { label: 'NDT tech initials', w: '14%' }, { label: 'Image', w: '44%' }, { label: 'Inspection date and result', w: '24%' }] }];
  }
  if (type === 'UT') {
    const sets: ResultSet[] = [];
    if (rows('weldRows').length) sets.push({ title: 'Weld examination results', rows: rows('weldRows'), get: r => [r.itemNo, r.weldId, r.size, r.material, r.indication, r.acceptReject, r.comments],
      cols: [{ label: 'Item', w: '7%' }, { label: 'Weld ID', w: '15%' }, { label: 'Size', w: '10%' }, { label: 'Material', w: '15%' }, { label: 'Indication', w: '16%' }, R, C('28%')] });
    if (rows('tmlRows').length || !sets.length) sets.push({ title: 'Thickness readings', rows: rows('tmlRows'), get: r => [r.tmlId, r.location, r.reading1, r.reading2, r.reading3, r.minReading, r.nominalThk, r.acceptReject, r.comments],
      cols: [{ label: 'TML', w: '8%' }, { label: 'Location', w: '13%' }, { label: 'Rdg 1', w: '8%' }, { label: 'Rdg 2', w: '8%' }, { label: 'Rdg 3', w: '8%' }, { label: 'Min.', w: '8%' }, { label: 'Nominal', w: '10%' }, R, C('20%')] });
    return sets;
  }
  if (type === 'VT') return [{ title: 'Visual examination results', rows: rows('vtRows').length ? rows('vtRows') : rows('weldRows'), get: r => [r.itemNo, r.weldId, r.jointType, r.size, r.material, r.defectType, r.acceptReject, r.comments],
    cols: [{ label: 'Item', w: '7%' }, { label: 'Weld ID', w: '13%' }, { label: 'Joint', w: '13%' }, { label: 'Size', w: '9%' }, { label: 'Material', w: '13%' }, { label: 'Defect', w: '14%' }, R, C('22%')] }];
  return [{ title: 'Examination results', rows: rows('weldRows'), get: r => [r.itemNo, r.drawingIso, r.size, r.weldId, r.welderId, r.material, r.acceptReject, r.comments],
    cols: [{ label: 'Item', w: '6%' }, { label: 'Drawing / ISO', w: '15%' }, { label: 'Size', w: '8%' }, { label: 'Weld ID', w: '12%' }, { label: 'Welder', w: '9%' }, { label: 'Material', w: '13%' }, R, C('28%')] }];
}

// ─── blocks ──────────────────────────────────────────────────────────────────
export type Block = { id: string; kind: 'node'; node: React.ReactNode; breakBefore?: boolean } | { id: string; kind: 'table'; set: ResultSet; setIndex: number };

function ResultTable({ set, from, to, continued, withHeading }: { set: ResultSet; from: number; to: number; continued: boolean; withHeading: boolean }) {
  const pad = set.dense ? '4px 4px' : '5px 6px';
  return (
    <div>
      {withHeading && <Heading>{set.title}{continued ? ' (continued)' : ''}</Heading>}
      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: set.dense ? 8 : 9 }}>
        <thead>
          <tr>{set.cols.map(c => <th key={c.label} style={{ width: c.w, textAlign: 'left', fontWeight: 500, fontSize: 8, color: MUTE, background: TINT, padding: pad, borderBottom: `1px solid ${HAIR}`, borderTop: `1px solid ${HAIR}` }}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {set.rows.slice(from, to).map((r, ri) => (
            <tr key={from + ri}>
              {set.get(r).map((v, ci) => {
                if (React.isValidElement(v)) return <td key={ci} style={{ padding: pad, borderBottom: `1px solid ${HAIR}`, verticalAlign: 'middle' }}>{v}</td>;
                const val = str(v); const isRes = set.cols[ci]?.label === 'Result';
                const color = isRes ? (/^reject/i.test(val) ? '#b42318' : /^accept/i.test(val) ? '#13663a' : INK) : INK;
                return <td key={ci} style={{ padding: pad, borderBottom: `1px solid ${HAIR}`, verticalAlign: set.middle ? 'middle' : 'top', fontSize: set.middle ? 10 : undefined, textAlign: set.middle ? 'center' : undefined, color, fontWeight: isRes && /^reject/i.test(val) ? 600 : 400, overflowWrap: 'anywhere', lineHeight: 1.35 }}>{val}</td>;
              })}
            </tr>
          ))}
          {set.rows.length === 0 && <tr><td colSpan={set.cols.length} style={{ padding: 10, color: FAINT, textAlign: 'center', borderBottom: `1px solid ${HAIR}` }}>No entries recorded</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export function SigCell({ title, sig, name, line }: { title: string; sig?: Row; name?: string; line?: string }) {
  const stamp = sig && str(sig.timestamp) ? new Date(str(sig.timestamp)).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' }) : '';
  return (
    <div>
      <div style={{ fontSize: 8, color: MUTE }}>{title}</div>
      <div style={{ height: 38, borderBottom: `1px solid ${INK}`, display: 'flex', alignItems: 'flex-end', paddingBottom: 2 }}>
        {sig && str(sig.signatureDataUrl) && <img src={str(sig.signatureDataUrl)} alt="" style={{ maxHeight: 34, maxWidth: 150, objectFit: 'contain' }} />}
      </div>
      <div style={{ marginTop: 4, fontSize: 9.5 }}>{str(sig?.signerName) || name || <span style={{ color: FAINT }}>—</span>}</div>
      <div style={{ fontSize: 8, color: MUTE, lineHeight: 1.45 }}>{[str(sig?.signerRole), str(sig?.organization)].filter(Boolean).join(' · ') || line}{stamp && <><br />Signed {stamp}</>}</div>
    </div>
  );
}

function buildBlocks(type: string, d: Row, attachments: Attachment[], company = ''): Block[] {
  if (type === 'CI') return buildCi(d, attachments, company);
  if (type === 'TPI') return buildTpi(d, attachments, company);
  const blocks: Block[] = [];
  const proc = [str(d.vinProcedure), str(d.vinProcedureRev) && `Rev ${str(d.vinProcedureRev)}`].filter(Boolean).join('  ');
  const L = (name: string) => name;
  const job: Field[] = [
    ['Client', str(d.client), 2], ['Work location', str(d.location), 2],
    ['Project', str(d.project), 2], [L('Item(s) examined'), str(d.examinedItems), 2],
    [L('Examination standard'), str(d.examinationStd), 2], [L('Acceptance standard'), str(d.acceptanceStd), 2],
    [L('Procedure'), proc], ['Client PO', str(d.clientPO)], ['Drawing no.', str(d.drawingNumber)], [L('Client spec.'), str(d.clientSpec) || str(d.vinDocNumber)],
  ];
  const core = new Set(['Client', 'Work location', L('Examination standard'), L('Acceptance standard'), L('Procedure')]);
  blocks.push({ id: 'job', kind: 'node', node: <div><Heading first>Job information</Heading><Fields items={job.filter(([l, v]) => v || core.has(l))} /></div> });

  for (const sec of (DETAILS[type] || []).filter(s => !s.after)) {
    const items: Field[] = sec.fields.map(([l, k, span]) => [l, /CalDue$/.test(k) ? dateText(d[k]) : str(d[k]), span]);
    if (items.some(([, v]) => v)) blocks.push({ id: `sec-${sec.title}`, kind: 'node', node: <div><Heading>{sec.title}</Heading><Fields items={items.filter(([, v]) => v)} /></div> });
  }
  if (str(d.examLimitations)) blocks.push({ id: 'lim', kind: 'node', node: <div><Heading>Examination limitations</Heading><Para text={str(d.examLimitations)} /></div> });
  blocks.push({ id: 'scope', kind: 'node', node: <div><Heading>Scope of work</Heading><Para text={str(d.scopeOfWork)} /></div> });

  if (type === 'UT') {
    const cal = ((d.calBlocks as Row[]) || []).filter(b => str(b.type) || str(b.serialNumber));
    if (cal.length) blocks.push({ id: 'calblocks', kind: 'node', node: <div><Heading>Calibration blocks</Heading><Fields items={cal.map(b => [str(b.type) || 'Calibration block', `S/N ${str(b.serialNumber) || 'N/A'}`] as Field)} /></div> });
    const probes = ((d.probeRows as Row[]) || []).filter(r => Object.values(r).some(v => str(v).trim()));
    if (probes.length) {
      const set: ResultSet = { title: 'Probe and technique details', dense: true, rows: probes,
        get: r => [r.angle, r.probeType, r.crystalSize, r.freq, r.serial, r.damping, r.testFrom, r.reflector, r.transfer, r.refDb, r.refFsh, r.scanDb, r.range],
        cols: [{ label: 'Angle (°)', w: '6%' }, { label: 'Probe type', w: '8%' }, { label: 'Crystal', w: '7%' }, { label: 'Freq. (MHz)', w: '7%' }, { label: 'Serial no.', w: '11%' }, { label: 'Damping (Ω)', w: '7%' }, { label: 'Test from', w: '10%' }, { label: 'Ref. reflector', w: '11%' }, { label: 'Transfer', w: '7%' }, { label: 'Ref. dB', w: '6%' }, { label: '% FSH', w: '6%' }, { label: 'Scan dB', w: '7%' }, { label: 'Range', w: '7%' }] };
      blocks.push({ id: 'probes', kind: 'node', node: <ResultTable set={set} from={0} to={probes.length} continued={false} withHeading /> });
    }
  }
  resultSets(type, d, attachments).forEach((set, i) => blocks.push({ id: `tbl-${i}`, kind: 'table', set, setIndex: i }));

  for (const sec of (DETAILS[type] || []).filter(s => s.after)) {
    const items: Field[] = sec.fields.map(([l, k, span]) => [l, str(d[k]), span]);
    if (items.some(([, v]) => v)) blocks.push({ id: `sec-${sec.title}`, kind: 'node', node: <div><Heading>{sec.title}</Heading><Fields items={items.filter(([, v]) => v)} /></div> });
  }
  const a = ((d.authorSignatures as Row[]) || [])[0]; const r = ((d.reviewerSignatures as Row[]) || [])[0];
  const cert = (c: unknown, reg: unknown) => [str(c), str(reg) && `Reg. ${str(reg)}`].filter(Boolean).join(' · ');
  blocks.push({
    id: 'concl', kind: 'node', node: (
      <div>
        <Heading>Conclusion</Heading>
        <Para text={str(d.conclusion)} />
        {str(d.meetsCodeReqs) && <div style={{ marginTop: 8 }}><Fields items={[['Meets code requirements', str(d.meetsCodeReqs)]]} cols={1} /></div>}
      </div>),
  });
  blocks.push({
    id: 'sign', kind: 'node', node: (
      <div>
        <Heading>Sign-off</Heading>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 26 }}>
          <SigCell title="Technician" sig={a} name={str(d.technicianName)} line={cert(d.technicianCert, d.technicianReg)} />
          <SigCell title="CWB supervisor" sig={r} name={str(d.supervisorName)} line={cert(d.supervisorCert, d.supervisorReg)} />
          <SigCell title="Client acknowledgement" name={str(d.clientRepName)} />
        </div>
      </div>),
  });

  const rowRefs = new Set(((d.railRows as Row[]) || []).map(r => str(r.photoRef)).filter(Boolean));   // Rail UT photos are printed with their result
  const imgs = attachments.filter(x => x.mimetype?.startsWith('image/') && !(x.clientRef && rowRefs.has(x.clientRef)));
  for (let i = 0; i < imgs.length; i += 2) {
    const pair = imgs.slice(i, i + 2);
    blocks.push({
      id: `ph-${i}`, kind: 'node', breakBefore: i === 0, node: (
        <div>
          {i === 0 && <Heading>Photographs</Heading>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, marginBottom: 6 }}>
            {pair.map(img => (
              <div key={img.id}>
                <div style={{ background: TINT, border: `1px solid ${HAIR}`, height: 210, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <img src={img.url} alt={img.caption || ''} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }} />
                </div>
                {img.caption && <div style={{ fontSize: 9, lineHeight: 1.45, marginTop: 5, whiteSpace: 'pre-wrap' }}>{img.caption}</div>}
              </div>))}
          </div>
        </div>),
    });
  }
  return blocks;
}

// ─── form-style tables used by the coating and third-party inspection reports ─
const TD: React.CSSProperties = { border: `1px solid ${HAIR}`, padding: '3px 5px', fontSize: 8.5, lineHeight: 1.35, verticalAlign: 'top', overflowWrap: 'anywhere' };
const TH: React.CSSProperties = { ...TD, background: TINT, color: MUTE, fontWeight: 500, fontSize: 8 };
const RED = '#b42318';
const resColor = (v: string) => (/^(reject|fail|no|n)$/i.test(v) ? RED : /^(accept|pass|yes|y)$/i.test(v) ? '#13663a' : INK);
const Res = (v: unknown) => { const t = str(v); return <span style={{ color: /^(reject|fail)/i.test(t) ? RED : /^(accept|pass)/i.test(t) ? '#13663a' : INK, fontWeight: /^reject/i.test(t) ? 600 : 400 }}>{t}</span>; };
const box = (on: boolean) => (on ? '☑' : '☐');

/** Label / value grid: each row is a list of [label, value] pairs; the last value stretches to fill the row. */
function KV({ rows, lw = '15%' }: { rows: [string, React.ReactNode][][]; lw?: string }) {
  const max = Math.max(...rows.map(r => r.length));
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
      <tbody>{rows.map((r, i) => (
        <tr key={i}>{r.map(([l, v], j) => (
          <React.Fragment key={j}>
            <th style={{ ...TH, width: lw, textAlign: 'left' }}>{l}</th>
            <td style={{ ...TD, color: v ? INK : FAINT }} colSpan={j === r.length - 1 ? 1 + (max - r.length) * 2 : 1}>{v || '—'}</td>
          </React.Fragment>))}
        </tr>))}
      </tbody>
    </table>
  );
}
function Grid({ head, rows, widths, center = [] }: { head: string[]; rows: React.ReactNode[][]; widths?: string[]; center?: number[] }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
      <thead><tr>{head.map((h, i) => <th key={i} style={{ ...TH, width: widths?.[i], textAlign: center.includes(i) ? 'center' : 'left' }}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} style={{ ...TD, textAlign: center.includes(j) ? 'center' : 'left', color: v ? INK : FAINT }}>{v || (center.includes(j) ? '' : '—')}</td>)}</tr>)}</tbody>
    </table>
  );
}
const joinParts = (parts: [string, unknown][]) => parts.filter(([, v]) => str(v).trim()).map(([l, v]) => (l ? `${l}: ${str(v)}` : str(v))).join('   |   ');
const nodeBlock = (id: string, node: React.ReactNode, breakBefore?: boolean): Block => ({ id, kind: 'node', node, breakBefore });

function signRows(d: Row, c: { company: string; inspector: string }) {
  const a = ((d.authorSignatures as Row[]) || [])[0]; const r = ((d.reviewerSignatures as Row[]) || [])[0];
  const when = (s?: Row) => (s && str(s.timestamp) ? dateText(str(s.timestamp).slice(0, 10)) : '');
  const img = (s?: Row) => (s && str(s.signatureDataUrl) ? <img src={str(s.signatureDataUrl)} alt="" style={{ maxHeight: 30, maxWidth: 140, objectFit: 'contain', display: 'block' }} /> : null);
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
      <thead><tr>{['Company', 'Print name', 'Signature', 'Date'].map(h => <th key={h} style={{ ...TH, textAlign: 'left' }}>{h}</th>)}</tr></thead>
      <tbody>
        <tr style={{ height: 38 }}><td style={{ ...TD, fontWeight: 600 }}>{c.company} (Inspector)</td><td style={TD}>{str(a?.signerName) || str(d.technicianName)}</td><td style={TD}>{img(a)}</td><td style={TD}>{when(a)}</td></tr>
        <tr style={{ height: 30 }}><td style={{ ...TD, fontWeight: 600 }}>Contractor</td><td style={TD}>{str(d.clientRepName)}</td><td style={TD} /><td style={TD} /></tr>
        <tr style={{ height: 30 }}><td style={{ ...TD, fontWeight: 600 }}>Reviewed by (2nd person)</td><td style={TD}>{str(r?.signerName) || str(d.supervisorName)}</td><td style={TD}>{img(r)}</td><td style={TD}>{when(r)}</td></tr>
      </tbody>
    </table>
  );
}

function photoBlocks(d: Row, attachments: Attachment[], mode: 'rows' | 'grid', heading: string): Block[] {
  const imgs = attachments.filter(x => x.mimetype?.startsWith('image/'));
  const out: Block[] = [];
  if (mode === 'rows') {
    imgs.forEach((img, i) => out.push(nodeBlock(`ph-${i}`, (
      <div>
        {i === 0 && <Heading>{heading}</Heading>}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', border: `1px solid ${HAIR}`, borderBottom: i === imgs.length - 1 ? undefined : 'none' }}>
          <div style={{ background: TINT, height: 190, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><img src={img.url} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} /></div>
          <div style={{ padding: '6px 10px', fontSize: 9.5, textDecoration: 'underline', whiteSpace: 'pre-wrap', borderLeft: `1px solid ${HAIR}` }}>Picture {i + 1}{img.caption ? `: ${img.caption}` : ''}</div>
        </div>
      </div>), i === 0)));
  } else {
    for (let i = 0; i < imgs.length; i += 2) {
      const pair = imgs.slice(i, i + 2);
      out.push(nodeBlock(`ph-${i}`, (
        <div>
          {i === 0 && <Heading>{heading}</Heading>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 6 }}>
            {pair.map((img, k) => (
              <div key={img.id}>
                <div style={{ background: TINT, border: `1px solid ${HAIR}`, height: 210, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><img src={img.url} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} /></div>
                {img.caption && <div style={{ fontSize: 9, lineHeight: 1.45, marginTop: 4, whiteSpace: 'pre-wrap' }}>Photo {i + k + 1}: {img.caption}</div>}
              </div>))}
          </div>
        </div>), i === 0));
    }
  }
  return out;
}

// ─── Field Coating Inspection report (follows form EG-QC-02A) ────────────────
function buildCi(d: Row, attachments: Attachment[], company: string): Block[] {
  const u = unitOf(d); const B: Block[] = [];
  const cert = [str(d.technicianCert), str(d.technicianReg) && `Reg. ${str(d.technicianReg)}`].filter(Boolean).join(', ');
  
  const specRow: [string, string][] = ([['Coating spec.', str(d.clientSpec)], ['Procedure', [str(d.vinProcedure), str(d.vinProcedureRev) && `Rev ${str(d.vinProcedureRev)}`].filter(Boolean).join(' ')], ['Drawing', str(d.drawingNumber)]] as [string, string][]).filter(([, v]) => v);
  const stdRow: [string, string][] = ([['Inspection std.', str(d.examinationStd)], ['Acceptance std.', str(d.acceptanceStd)]] as [string, string][]).filter(([, v]) => v);
  const head: [string, React.ReactNode][][] = [[['Client', str(d.client)], ['Job No.', str(d.jobNumber)], ['Date', dateText(d.examinationDate)]], [['Element / Grid', str(d.examinedItems)], ['Inspector', str(d.technicianName)], ['Cert. No.', cert]]];
  if (specRow.length) head.push(specRow);
  if (stdRow.length) head.push(stdRow);
  B.push(nodeBlock('ci-head', <KV rows={head} />));

  // 1. environmental conditions: one column per activity
  const env = usedRows(d.envRows);
  const limits = str(d.envLimits) || ENV_LIMITS_DEFAULT;
  const envHead = ['Activity →', ...env.map(r => str(r.stage) || '—')];
  const w = [`${Math.max(16, 100 - env.length * 14)}%`, ...env.map(() => `${Math.min(14, 84 / Math.max(1, env.length))}%`)];
  const envRowsOut: React.ReactNode[][] = [
    ['Date / Time', ...env.map(r => timeText(r.dateTime))], ['Air Temp (°C)', ...env.map(r => r.ambientTemp)], ['Relative Humidity (%)', ...env.map(r => r.rh)],
    ['Dew Point (°C)', ...env.map(r => { const c = envCheck(r); return Number.isFinite(c.dp) ? fmt(c.dp) : ''; })], ['Steel Temp (°C)', ...env.map(r => r.surfaceTemp)],
  ];
  if (env.some(r => str(r.acceptReject))) envRowsOut.push(['Result', ...env.map(r => Res(r.acceptReject))]);
  B.push(nodeBlock('ci-env', (
    <div><Heading>1. Environmental conditions</Heading>
      {env.length ? <Grid head={envHead} rows={envRowsOut} widths={w} center={env.map((_, i) => i + 1)} /> : <Para text="" />}
      <div style={{ fontSize: 7.5, color: RED, marginTop: 3, lineHeight: 1.4 }}>Limits: {limits}</div>
      {(str(d.envInstrument) || str(d.envCalDue)) && <div style={{ fontSize: 7.5, color: MUTE, marginTop: 2 }}>Instrument: {str(d.envInstrument) || '—'}{str(d.envCalDue) ? `   |   Cal. due: ${dateText(d.envCalDue)}` : ''}</div>}
    </div>)));

  // 2. surface preparation
  const galv = /galvan/i.test(str(d.substrateMaterial));
  B.push(nodeBlock('ci-prep', (
    <div><Heading>2. Surface preparation</Heading>
      <KV lw="14%" rows={[
        [['Substrate', str(d.substrateMaterial)]],
        [['Solvent clean', joinParts([['SSPC-SP 1 performed', d.solventClean], ['Water break test', d.waterBreak], ['Salt test (Bresle) µg/cm²', d.saltsResult], ['', d.solventNote]])]],
        [['Method', joinParts([['', d.prepMethod], ['', d.prepNote], ['Consultant approval on file', d.consultantApproval], ['Ref', d.consultantRef]])]],
        [['Result', joinParts([['Dull & sheen free', d.dullSheen], ['Dust removed', d.dustRemoved], ...(galv ? [['Zinc cut to steel', d.zincCut], [`Zinc before (avg) ${u}`, d.zincBefore], ['After', d.zincAfter], ['Removed', d.zincRemoved]] as [string, unknown][] : [])])]],
      ]} />
    </div>)));

  // 3. surface profile
  const prof = usedRows(d.profileRows);
  const profHead = ['Location', 'Rdg 1', 'Rdg 2', 'Rdg 3', 'Rdg 4', 'Rdg 5', 'Average', ...(prof.some(r => str(r.acceptReject)) ? ['Result'] : [])];
  B.push(nodeBlock('ci-profile', (
    <div><Heading>3. Surface profile</Heading>
      {str(d.profileTarget) && <div style={{ fontSize: 8.5, marginBottom: 4 }}>Target: {str(d.profileTarget)}</div>}
      <KV lw="14%" rows={[
        [['Tape grade', str(d.profileTape)], ['Method', str(d.profileMethod)]],
        [['Micrometer S/N', str(d.profileGaugeSN)], ['Cal. expires', dateText(d.profileCalDue)], ['Backing subtracted', str(d.profileBacking)]],
      ]} />
      <div style={{ height: 4 }} />
      <Grid head={profHead} widths={['26%', '9%', '9%', '9%', '9%', '9%', '11%', '18%']} center={[1, 2, 3, 4, 5, 6, 7]}
        rows={prof.length ? prof.map(r => { const st = stats(DFT_KEYS.map(k => r[k])); return [str(r.location), ...DFT_KEYS.map(k => str(r[k])), st ? fmt(st.avg) : '', ...(profHead.includes('Result') ? [Res(r.acceptReject)] : [])]; }) : [['', '', '', '', '', '', '', ...(profHead.includes('Result') ? [''] : [])]]} />
      {(str(d.replicaGrade) || str(d.replicaReading)) && <div style={{ fontSize: 8.5, marginTop: 4 }}>Replica tape (see photographs). Grade: {str(d.replicaGrade) || '—'}   Reading: {str(d.replicaReading) || '—'} {u}</div>}
    </div>)));

  // 4. coating application + DFT
  const coats = usedRows(d.coatRows), dft = usedRows(d.dftRows);
  const methods: string[] = Array.isArray(d.applyMethods) ? (d.applyMethods as unknown as string[]) : [];
  const covered = (coat: string) => stats(dft.filter(r => str(r.coat) === coat).flatMap(r => DFT_KEYS.map(k => r[k])));
  B.push(nodeBlock('ci-coat', (
    <div><Heading>4. Coating application</Heading>
      <div style={{ fontSize: 8.5, marginBottom: 4 }}>{['Brush', 'Roller', 'Brush stripe coat', 'Airless spray', 'Conventional spray'].filter(m => methods.includes(m) || ['Brush', 'Roller', 'Brush stripe coat'].includes(m)).map(m => `${box(methods.includes(m))} ${m}`).join('    ')}{str(d.applyNote) && <b style={{ marginLeft: 12, color: RED }}>{str(d.applyNote)}</b>}</div>
      <Grid head={['Coating applied', 'Batch A', 'Batch B', 'Expiry', 'Colour', `Req'd (${u})`, 'Min', 'Max', 'Avg / No.']} widths={['24%', '10%', '10%', '10%', '9%', '9%', '7%', '7%', '14%']} center={[5, 6, 7, 8]}
        rows={coats.length ? coats.map(r => { const st = covered(str(r.coat)); return [[str(r.product), str(r.coat) && `(${str(r.coat)})`].filter(Boolean).join(' '), str(r.batchA), str(r.batchB), dateText(r.expiry), str(r.colour), rangeText(r.specMin, r.specMax), st ? fmt(st.min) : '', st ? fmt(st.max) : '', st ? `${fmt(st.avg)} / ${st.n}` : '']; }) : [['', '', '', '', '', '', '', '', '']]} />
      <div style={{ height: 4 }} />
      <KV lw="14%" rows={[[['DFT gauge', str(d.dftGauge)], ['Cal. date', dateText(d.dftCalDue)], ['Shims verified', str(d.shimsVerified)], ['Zinc deducted', str(d.zincDeducted)]]]} />
    </div>)));
  if (dft.length) B.push({ id: 'ci-dft', kind: 'table', setIndex: 0, set: { title: `DFT readings (${u})`, dense: true, rows: dft,
    get: r => { const c = dftCheck(r); return [r.location, r.coat, ...DFT_KEYS.map(k => r[k]), c.s ? fmt(c.s.avg) : '', c.s ? fmt(c.s.min) : '', c.s ? fmt(c.s.max) : '', rangeText(r.specMin, r.specMax), r.acceptReject]; },
    cols: [{ label: 'Location', w: '19%' }, { label: 'Coat', w: '11%' }, ...DFT_KEYS.map((k, i) => ({ label: `R${i + 1}`, w: '6%' })), { label: 'Avg.', w: '7%' }, { label: 'Low', w: '6%' }, { label: 'High', w: '6%' }, { label: 'Required', w: '11%' }, { label: 'Result', w: '10%' }] } });

  // 5. adhesion
  const adh = usedRows(d.adhesionRows);
  if (adh.length || str(d.adhesionMethod)) B.push(nodeBlock('ci-adh', (
    <div><Heading>5. Adhesion test</Heading>
      {str(d.adhesionMethod) && <div style={{ fontSize: 8.5, marginBottom: 4 }}>{str(d.adhesionMethod)}</div>}
      <Grid head={['Location', 'Coat tested', 'Cure (days)', 'Rating (5A–0A)', 'Criterion', 'Result']} widths={['24%', '18%', '12%', '16%', '16%', '14%']} center={[2, 3]}
        rows={adh.length ? adh.map(r => [str(r.location), str(r.coat), str(r.cure), str(r.rating), str(r.criterion), Res(r.acceptReject)]) : [['', '', '', '', '', '']]} />
      <div style={{ fontSize: 8, color: MUTE, marginTop: 3 }}>Acceptance criterion agreed in writing by: {str(d.adhesionAgreedBy) || '—'}    Date: {dateText(d.adhesionAgreedDate) || '—'}    Fracture mode: {str(d.adhesionFracture) || '—'}</div>
    </div>)));

  // 6. verification checklist
  const cl = (d.checklist as Record<string, string>) || {};
  const mark = (k: string, v: string) => (cl[k] === v ? '☑' : '☐');
  const half = Math.ceil(CHECKLIST.length / 2);
  const chkRow = (it?: { key: string; label: string; noNa?: boolean }): React.ReactNode[] => (it ? [it.label, mark(it.key, 'Y'), mark(it.key, 'N'), it.noNa ? '' : mark(it.key, 'NA')] : ['', '', '', '']);
  B.push(nodeBlock('ci-check', (
    <div><Heading>6. Verification checklist</Heading>
      <Grid head={['Item', 'Y', 'N', 'NA', 'Item', 'Y', 'N', 'NA']} widths={['29%', '5%', '5%', '6%', '29%', '5%', '5%', '6%']} center={[1, 2, 3, 5, 6, 7]}
        rows={Array.from({ length: half }, (_, i) => [...chkRow(CHECKLIST[i]), ...chkRow(CHECKLIST[i + half])])} />
    </div>)));

  // 7. comments, photos, signatures
  const imgs = attachments.filter(x => x.mimetype?.startsWith('image/'));
  B.push(nodeBlock('ci-comments', (
    <div><Heading>7. Comments / deficiencies</Heading>
      <div style={{ border: `1px solid ${HAIR}`, padding: '5px 7px', minHeight: 40 }}><Para text={str(d.conclusion)} /></div>
      <div style={{ fontSize: 8.5, marginTop: 4 }}>{str(d.meetsCodeReqs) && <span>Meets specification: <b>{str(d.meetsCodeReqs)}</b>      </span>}Photographs taken: {imgs.length} image{imgs.length === 1 ? '' : 's'}{imgs.length ? ' (attached with this report)' : ''}.   Photo log attached: {box(imgs.length > 0)} Y {box(imgs.length === 0)} N</div>
    </div>)));
  B.push(nodeBlock('ci-sign', <div style={{ marginTop: 10 }}>{signRows(d, { company, inspector: str(d.technicianName) })}</div>));
  B.push(...photoBlocks(d, attachments, 'rows', 'Inspection photographs'));
  return B;
}

// ─── Third Party Inspection report (follows form EIS/EVI/01) ─────────────────
function buildTpi(d: Row, attachments: Attachment[], _company: string): Block[] {
  const B: Block[] = [];
  const stage = str(d.tpiReportStage);
  B.push(nodeBlock('tpi-general', (
    <div><Heading first>1.0 General</Heading>
      <KV lw="14%" rows={[
        [['Insp. Date(s)', str(d.tpiDates) || dateText(d.examinationDate)], ['Supplier', str(d.tpiVendor)]],
        [['Project Name', str(d.project)], ['Location', str(d.location)]],
        [['Project Number', str(d.tpiProjectNo)], ['Contact', str(d.tpiContact)]],
        [['PO Number(s)', str(d.clientPO)], ['Title', str(d.tpiContactTitle)]],
        [['Inspection By', str(d.technicianName)], ['Telephone', str(d.tpiPhone)]],
        [['Owner', str(d.client)], ['Planned Ship Date', str(d.tpiShipDate)]],
        [['Inspection Assignment', str(d.tpiAssignment)], ['Report #', `${str(d.reportNumber)}${stage ? ` (${stage})` : ''}`]],
      ]} />
    </div>)));
  const items = usedRows(d.tpiItems);
  B.push(nodeBlock('tpi-items', (
    <div><Heading>2.0 Equipment / item description / reference documents</Heading>
      <Grid head={['Item #', 'Document # / Revision', 'Description']} widths={['16%', '38%', '46%']} rows={items.length ? items.map(r => [str(r.itemNo), str(r.document), str(r.description)]) : [['', '', '']]} />
    </div>)));
  const listItem = (id: string, heading: string | null, label: string, row: Row, main: string, note?: string, sub?: boolean) => nodeBlock(id, (
    <div>
      {heading && <Heading>{heading}</Heading>}
      <div style={{ display: 'flex', gap: 6, padding: '3px 8px', marginLeft: sub ? 18 : 0, background: '#f6f7f9', fontSize: 9.5, lineHeight: 1.5 }}>
        <span style={{ minWidth: 14 }}>{label}</span>
        <span style={{ whiteSpace: 'pre-wrap' }}>{main}{note && <span style={{ color: RED }}> {note}</span>}</span>
      </div>
    </div>));
  const acts = numbered(usedRows(d.tpiActivities));
  if (!acts.length) B.push(nodeBlock('tpi-acts', <div><Heading>3.0 Activities performed</Heading><Para text="" /></div>));
  acts.forEach(({ label, row }, i) => B.push(listItem(`tpi-act-${i}`, i === 0 ? '3.0 Activities performed' : null, label, row, str(row.text), str(row.date) ? `${dateText(row.date)}` : undefined, !!row.sub)));
  const concerns = usedRows(d.tpiConcerns);
  if (!concerns.length) B.push(nodeBlock('tpi-con', <div><Heading>4.0 Concerns</Heading><Para text="None recorded." /></div>));
  concerns.forEach((r, i) => B.push(listItem(`tpi-con-${i}`, i === 0 ? '4.0 Concerns' : null, `${i + 1}.`, r, str(r.text), str(r.resolution) ? `${str(r.date) ? dateText(r.date) + ' ' : ''}${str(r.resolution)}` : undefined)));
  B.push(nodeBlock('tpi-concl', (
    <div><Heading>5.0 Conclusion</Heading>
      <div style={{ background: '#f6f7f9', padding: '5px 8px' }}><Para text={str(d.conclusion)} /></div>
      {(str(d.tpiOutcome) || str(d.meetsCodeReqs)) && <div style={{ fontSize: 9, marginTop: 4 }}>{str(d.tpiOutcome) && <span>Outcome: <b>{str(d.tpiOutcome)}</b>     </span>}{str(d.meetsCodeReqs) && <span>Meets contract requirements: <b>{str(d.meetsCodeReqs)}</b></span>}</div>}
    </div>)));
  B.push(nodeBlock('tpi-att', <div><Heading>6.0 List of attachments</Heading><div style={{ background: '#f6f7f9', padding: '5px 8px' }}><Para text={str(d.tpiAttachments) || 'Photos, certificates etc.'} /></div></div>));
  const h = tpiHours(d); const a = ((d.authorSignatures as Row[]) || [])[0]; const r = ((d.reviewerSignatures as Row[]) || [])[0];
  const hv = (v: unknown) => str(v) || '';
  B.push(nodeBlock('tpi-by', (
    <div><Heading>7.0 Inspected by</Heading>
      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.2fr 1fr', gap: 22 }}>
        <SigCell title="Name" sig={a} name={str(d.technicianName)} line={str(d.technicianCert)} />
        <SigCell title="Function" name={str(d.tpiFunction) || 'Third Party Inspector'} />
        <SigCell title="Reviewed by" sig={r} name={str(d.supervisorName)} />
      </div>
      <div style={{ height: 8 }} />
      <Grid head={['Inspection hours this report', 'Travel time this report', 'Reporting time this report', 'Total hours this report', 'Total hours used to date', 'Total hours assigned', 'Total hours remaining']} center={[0, 1, 2, 3, 4, 5, 6]}
        rows={[[hv(d.tpiHoursInspection), hv(d.tpiHoursTravel), hv(d.tpiHoursReporting), Number.isFinite(h.total) ? fmt(h.total, 2) : '', hv(d.tpiHoursToDate), hv(d.tpiHoursAssigned) || 'N/A', Number.isFinite(h.remaining) ? fmt(h.remaining, 2) : 'N/A']]} />
    </div>)));
  B.push(...photoBlocks(d, attachments, 'grid', '8.0 Digital photographs'));
  return B;
}

// ─── pagination ──────────────────────────────────────────────────────────────
export type Piece = { blockId: string; from?: number; to?: number; continued?: boolean };
export interface Measure { h1: number; hN: number; blocks: Record<string, { h: number; head?: number; thead?: number; rows?: number[] }> }

export function paginate(blocks: Block[], m: Measure): Piece[][] {
  const GAP = 2;
  const pages: Piece[][] = [[]]; let used = 0; let avail = PAGE_H - TOP - BOTTOM - m.h1 - 14;
  const next = () => { pages.push([]); used = 0; avail = PAGE_H - TOP - BOTTOM - m.hN - 14; };
  for (const b of blocks) {
    const mb = m.blocks[b.id]; if (!mb) continue;
    if (b.kind === 'node') {
      if (used > 0 && (b.breakBefore || used + mb.h > avail)) next();
      pages[pages.length - 1].push({ blockId: b.id }); used += mb.h + GAP; continue;
    }
    const rows = mb.rows || []; const head = (mb.head || 0) + (mb.thead || 0);
    if (rows.length === 0) { if (used + mb.h > avail && used > 0) next(); pages[pages.length - 1].push({ blockId: b.id, from: 0, to: 0 }); used += mb.h + GAP; continue; }
    let i = 0; let continued = false;
    while (i < rows.length) {
      const first = rows[i] + (i + 1 < rows.length ? rows[i + 1] : 0);
      if (used + head + Math.min(first, rows[i] * 2) > avail && used > 0) { next(); }
      let h = head; let j = i;
      while (j < rows.length && used + h + rows[j] <= avail) { h += rows[j]; j++; }
      if (j === i) { j = i + 1; h += rows[i]; }            // a single very tall row: let it through
      pages[pages.length - 1].push({ blockId: b.id, from: i, to: j, continued }); used += h + GAP;
      i = j; continued = true;
      if (i < rows.length) next();
    }
  }
  return pages;
}

export function ReportPreview({ type, data, attachments = [], onReady }: ReportPreviewProps) {
  const c = useCompany();
  const d = (data ?? {}) as Row;
  const blocks = buildBlocks(type, d, attachments, c.name);
  const measureRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<Piece[][] | null>(null);
  const [tick, setTick] = useState(0);
  const sig = JSON.stringify([type, d, attachments.map(a => [a.id, a.caption, a.url]), c]);

  useEffect(() => { (document as any).fonts?.ready?.then(() => setTick(t => t + 1)); }, []);

  useLayoutEffect(() => {
    const root = measureRef.current; if (!root) return;
    const q = (s: string) => root.querySelector<HTMLElement>(s);
    const m: Measure = { h1: q('[data-m="h1"]')?.offsetHeight || 120, hN: q('[data-m="hN"]')?.offsetHeight || 120, blocks: {} };
    for (const b of blocks) {
      const el = root.querySelector<HTMLElement>(`[data-b="${b.id}"]`); if (!el) continue;
      if (b.kind === 'table') {
        const heading = el.querySelector<HTMLElement>(':scope > div > div'); const thead = el.querySelector('thead') as HTMLElement | null;
        const rows = Array.from(el.querySelectorAll('tbody tr')).map(r => (r as HTMLElement).offsetHeight);
        m.blocks[b.id] = { h: el.offsetHeight, head: (heading?.offsetHeight || 0) + 21, thead: thead?.offsetHeight || 22, rows: b.set.rows.length ? rows : [] };
      } else m.blocks[b.id] = { h: el.offsetHeight + 4 };
    }
    setPages(paginate(blocks, m));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, tick]);

  // tell the caller (print page) when pages are laid out, fonts are loaded and images have loaded
  useEffect(() => {
    if (!pages || !onReady) return;
    let cancelled = false;
    (async () => {
      try { await (document as any).fonts?.ready; } catch { /* ignore */ }
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.report-page img'));
      await Promise.all(imgs.map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = () => r(null); })));
      await new Promise(r => setTimeout(r, 250));
      if (!cancelled) onReady();
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages]);

  const byId = new Map(blocks.map(b => [b.id, b]));
  const total = pages?.length || 1;

  return (
    <div style={{ width: PAGE_W, fontFamily: FONT, color: INK }}>
      {/* hidden measuring copy (same width and fonts) */}
      <div ref={measureRef} className="no-print" aria-hidden style={{ position: 'absolute', left: -20000, top: 0, width: CONTENT_W, visibility: 'hidden', fontFamily: FONT, color: INK }}>
        <div data-m="h1"><Header c={c} type={type} d={d} /></div>
        <div data-m="hN"><Header c={c} type={type} d={d} /></div>
        {blocks.map(b => b.kind === 'node'
          ? <div key={b.id} data-b={b.id}>{b.node}</div>
          : <div key={b.id} data-b={b.id}><ResultTable set={b.set} from={0} to={b.set.rows.length} continued={false} withHeading /></div>)}
      </div>

      {(pages || [[]]).map((pieces, pi) => (
        <div key={pi} className="report-page" style={{ width: PAGE_W, height: PAGE_H, background: '#fff', position: 'relative', boxSizing: 'border-box', padding: `${TOP}px ${MX}px ${BOTTOM}px`, marginBottom: 18, boxShadow: '0 1px 4px rgba(27,27,27,.12)', overflow: 'hidden', fontSize: 10 }}>
          <Header c={c} type={type} d={d} />
          <div style={{ marginTop: 14 }}>
            {pieces.map(p => {
              const b = byId.get(p.blockId); if (!b) return null;
              return b.kind === 'node'
                ? <div key={p.blockId}>{b.node}</div>
                : <ResultTable key={`${p.blockId}-${p.from}`} set={b.set} from={p.from ?? 0} to={p.to ?? b.set.rows.length} continued={!!p.continued} withHeading />;
            })}
          </div>
          <Footer c={c} d={d} page={pi + 1} total={total} form={FORM_CODES[type]} />
        </div>
      ))}
    </div>
  );
}