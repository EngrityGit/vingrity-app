/**
 * Coating inspection and third-party inspection: shared definitions and the small calculations
 * (dew point, film thickness checks). Used by the form, the live preview and the printed report,
 * so all three always agree.
 */

export type Row = Record<string, string>;
/** Rows read from saved report data can hold any value, so the calculations accept that. */
export type AnyRow = Record<string, any>;

// ─── limits used for the suggested results ────────────────────────────────────
/** Surface temperature must be at least this far above the dew point (SSPC-PA 1 / ISO 8502-4 practice). */
export const DEW_MARGIN_C = 3;
/** Application is normally not allowed above this relative humidity. */
export const RH_MAX = 85;
/** An individual DFT reading may not be below this share of the minimum, or above this share of the maximum (SSPC-PA 2 level 3 limits). */
export const DFT_LOW = 0.8, DFT_HIGH = 1.2;

// ─── helpers ──────────────────────────────────────────────────────────────────
export const num = (v: unknown): number => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
export const has = (v: unknown) => String(v ?? '').trim() !== '';
export const fmt = (n: number, digits = 1) => (Number.isFinite(n) ? String(Math.round(n * 10 ** digits) / 10 ** digits) : '');
export const usedRows = (rows: unknown): AnyRow[] => (Array.isArray(rows) ? rows : []).filter(r => r && Object.values(r).some(v => String(v ?? '').trim()));

export interface Stats { n: number; avg: number; min: number; max: number }
export function stats(values: unknown[]): Stats | null {
  const v = values.map(num).filter(Number.isFinite);
  if (!v.length) return null;
  return { n: v.length, avg: v.reduce((a, b) => a + b, 0) / v.length, min: Math.min(...v), max: Math.max(...v) };
}

/** Dew point in °C from air temperature (°C) and relative humidity (%) — Magnus formula. */
export function dewPoint(tempC: number, rh: number): number {
  if (!Number.isFinite(tempC) || !Number.isFinite(rh) || rh <= 0 || rh > 100) return NaN;
  const g = Math.log(rh / 100) + (17.62 * tempC) / (243.12 + tempC);
  return (243.12 * g) / (17.62 - g);
}

// ─── environmental conditions ─────────────────────────────────────────────────
export interface EnvCheck { dp: number; delta: number; ok: boolean | null; reason: string }
export function envCheck(r: AnyRow): EnvCheck {
  const ambient = num(r.ambientTemp), surface = num(r.surfaceTemp), rh = num(r.rh);
  const dp = dewPoint(ambient, rh);
  if (!Number.isFinite(dp) || !Number.isFinite(surface)) return { dp, delta: NaN, ok: null, reason: '' };
  const delta = surface - dp;
  if (delta < DEW_MARGIN_C) return { dp, delta, ok: false, reason: `Surface is only ${fmt(delta)} °C above the dew point (needs ${DEW_MARGIN_C} °C)` };
  if (rh > RH_MAX) return { dp, delta, ok: false, reason: `Humidity is above ${RH_MAX}%` };
  return { dp, delta, ok: true, reason: '' };
}
export const ENV_LIMITS_DEFAULT = `Air & steel ≥ 4 °C | Steel ≤ 50 °C | RH ≤ ${RH_MAX}% | Steel ≥ ${DEW_MARGIN_C} °C above dew point`;

// ─── dry film thickness ───────────────────────────────────────────────────────
export const DFT_KEYS = ['r1', 'r2', 'r3', 'r4', 'r5'] as const;
export interface DftCheck { s: Stats | null; min: number; max: number; ok: boolean | null; reason: string }
export function dftCheck(r: AnyRow): DftCheck {
  const s = stats(DFT_KEYS.map(k => r[k]));
  const min = num(r.specMin), max = num(r.specMax);
  if (!s || (!Number.isFinite(min) && !Number.isFinite(max))) return { s, min, max, ok: null, reason: '' };
  if (Number.isFinite(min) && s.avg < min) return { s, min, max, ok: false, reason: `Average ${fmt(s.avg)} is below the minimum ${fmt(min)}` };
  if (Number.isFinite(max) && s.avg > max) return { s, min, max, ok: false, reason: `Average ${fmt(s.avg)} is above the maximum ${fmt(max)}` };
  if (Number.isFinite(min) && s.min < min * DFT_LOW) return { s, min, max, ok: false, reason: `A reading of ${fmt(s.min)} is below ${Math.round(DFT_LOW * 100)}% of the minimum` };
  if (Number.isFinite(max) && s.max > max * DFT_HIGH) return { s, min, max, ok: false, reason: `A reading of ${fmt(s.max)} is above ${Math.round(DFT_HIGH * 100)}% of the maximum` };
  return { s, min, max, ok: true, reason: '' };
}

// ─── surface profile ──────────────────────────────────────────────────────────
export function profileCheck(r: AnyRow, specMin: unknown, specMax: unknown): DftCheck {
  const s = stats(DFT_KEYS.map(k => r[k]));
  const min = num(specMin), max = num(specMax);
  if (!s || (!Number.isFinite(min) && !Number.isFinite(max))) return { s, min, max, ok: null, reason: '' };
  if (Number.isFinite(min) && s.avg < min) return { s, min, max, ok: false, reason: `Average ${fmt(s.avg)} is below the minimum ${fmt(min)}` };
  if (Number.isFinite(max) && s.avg > max) return { s, min, max, ok: false, reason: `Average ${fmt(s.avg)} is above the maximum ${fmt(max)}` };
  return { s, min, max, ok: true, reason: '' };
}

export const resultOf = (ok: boolean | null) => (ok === null ? '' : ok ? 'Accept' : 'Reject');
export const rangeText = (min: unknown, max: unknown, unit = '') => {
  const a = has(min), b = has(max);
  return a && b ? `${min}–${max}${unit}` : a ? `≥ ${min}${unit}` : b ? `≤ ${max}${unit}` : '';
};
/** Film thickness unit chosen for the report (the field coating form works in mils by default). */
export const unitOf = (d: AnyRow) => (d.coatUnit === 'µm' ? 'µm' : 'mils');

// ─── pick lists ───────────────────────────────────────────────────────────────
export const ENV_STAGES = ['Solvent clean', 'Abrasion', 'Primer', 'Tie coat', 'Intermediate coat', 'Topcoat 1', 'Topcoat 2', 'Stripe coat'];
export const COAT_NAMES = ['Primer', 'Tie coat', 'Intermediate', 'Topcoat 1', 'Topcoat 2', 'Stripe coat'];
export const SUBSTRATES = ['Carbon steel', 'Hot-dip galvanized', 'Stainless steel', 'Aluminum', 'Concrete', 'Previously coated steel'];
export const PREP_METHODS = ['Solvent clean (SSPC-SP 1)', 'Hand tool (SSPC-SP 2)', 'Power tool (SSPC-SP 3)', 'Brush-off blast (SSPC-SP 7)', 'Commercial blast (SSPC-SP 6 / Sa 2)', 'Near-white blast (SSPC-SP 10 / Sa 2½)', 'White metal blast (SSPC-SP 5 / Sa 3)', 'Sweep blast of galvanizing (SSPC-SP 16)', 'Mechanical abrasion (sanding)', 'Water jetting', 'Power tool to bare metal (SSPC-SP 11)'];
export const YES_NO_NA = ['Yes', 'No', 'N/A'];
export const YES_NO = ['Yes', 'No'];
export const TAPE_GRADES = ['Coarse Minus (0.5–1.0 mils)', 'Coarse (0.8–2.0 mils)', 'X-Coarse (1.5–4.5 mils)'];
export const PROFILE_METHODS = ['ASTM D 4417-C (replica tape)', 'ASTM D 4417-B (depth gauge)', 'ASTM D 4417-A (comparator)'];
export const APPLY_METHODS = ['Brush', 'Roller', 'Brush stripe coat', 'Airless spray', 'Conventional spray'];
export const BACKING = ['Manually', 'Gauge pre-set'];
export const CHECKLIST: { key: string; label: string; noNa?: boolean }[] = [
  { key: 'shims', label: 'DFT gauge verified against certified shims', noNa: true },
  { key: 'colour', label: 'Colour verified vs approved drawdown' },
  { key: 'diffColour', label: 'Each coat a different colour' },
  { key: 'stripe', label: 'Stripe coat at edges, bolts, corners' },
  { key: 'recoat', label: 'Recoat window observed (max & min)' },
  { key: 'potLife', label: 'Pot life observed; no expired material' },
  { key: 'wft', label: 'Painters carrying WFT gauges' },
  { key: 'defects', label: 'No runs, sags, holidays, orange peel' },
];

// ─── blank rows ───────────────────────────────────────────────────────────────
export const blankProfile = (): Row => ({ location: '', r1: '', r2: '', r3: '', r4: '', r5: '', acceptReject: '', manual: '' });
export const blankEnv = (stage = ''): Row => ({ stage, dateTime: '', ambientTemp: '', surfaceTemp: '', rh: '', acceptReject: '', manual: '' });
export const blankCoat = (coat = ''): Row => ({ coat, product: '', batchA: '', batchB: '', expiry: '', colour: '', specMin: '', specMax: '' });
export const blankDft = (coat = '', specMin = '', specMax = ''): Row => ({ location: '', coat, r1: '', r2: '', r3: '', r4: '', r5: '', specMin, specMax, acceptReject: '', manual: '' });
export const blankAdhesion = (): Row => ({ location: '', coat: '', cure: '', rating: '', criterion: '', acceptReject: '' });

export const CI_DEFAULTS: Record<string, any> = {
  coatUnit: 'mils',
  envLimits: '', envInstrument: '', envCalDue: '', envRows: [] as Row[],
  substrateMaterial: '', solventClean: '', waterBreak: '', saltsResult: '', solventNote: '',
  prepMethod: '', prepNote: '', consultantApproval: '', consultantRef: '',
  dullSheen: '', dustRemoved: '', zincCut: '', zincBefore: '', zincAfter: '', zincRemoved: '',
  profileTarget: '', profileTape: '', profileMethod: '', profileGaugeSN: '', profileCalDue: '', profileBacking: '', profileSpecMin: '', profileSpecMax: '', profileRows: [] as Row[], replicaGrade: '', replicaReading: '',
  applyMethods: [] as string[], applyNote: '', coatRows: [] as Row[],
  dftGauge: '', dftGaugeSN: '', dftCalDue: '', shimsVerified: '', zincDeducted: '', dftRows: [] as Row[],
  adhesionMethod: '', adhesionRows: [] as Row[], adhesionAgreedBy: '', adhesionAgreedDate: '', adhesionFracture: '',
  checklist: {} as Record<string, string>,
};

// ─── third party inspection ───────────────────────────────────────────────────
export const TPI_OUTCOMES = ['Released', 'Released with comments', 'Not released (hold)', 'Rejected', 'Interim, work continues'];
export const TPI_STANDARD_ACTIVITIES: string[] = [
  'Verified Material Test Reports and heat numbers against the shop traveler.',
  'Verified welding procedures and welder qualification records against the filler metal used and welder stamps.',
  'Fit-up and dimensional inspection against the drawing.',
  'Witnessed welding and visual inspection of welds.',
  'Reviewed NDE reports (UT, RT, MT, PT).',
  'Witnessed pressure / hydrostatic test.',
  'Reviewed the data book and code forms.',
];

export const blankTpiItem = (): Row => ({ itemNo: '', document: '', description: '' });
export const blankTpiActivity = (text = ''): Row => ({ text, date: '', sub: '' });
export const blankTpiConcern = (): Row => ({ text: '', date: '', resolution: '' });

export const TPI_DEFAULTS: Record<string, any> = {
  tpiDates: '', tpiVendor: '', tpiProjectNo: '', tpiContact: '', tpiContactTitle: '', tpiPhone: '', tpiShipDate: '', tpiAssignment: '', tpiReportStage: '',
  tpiItems: [] as Row[], tpiActivities: [] as Row[], tpiConcerns: [] as Row[],
  tpiOutcome: '', tpiAttachments: '', tpiFunction: '',
  tpiHoursInspection: '', tpiHoursTravel: '', tpiHoursReporting: '', tpiHoursToDate: '', tpiHoursAssigned: '',
};

/** Numbered text of a list where rows can be sub-items (1, 2, A, B, 3 ...). */
export function numbered(rows: AnyRow[]): { label: string; row: AnyRow }[] {
  let n = 0, s = 0; const out: { label: string; row: AnyRow }[] = [];
  for (const r of rows) {
    if (r.sub && n > 0) { out.push({ label: `${String.fromCharCode(65 + (s++ % 26))}.`, row: r }); } else { n++; s = 0; out.push({ label: `${n}.`, row: r }); }
  }
  return out;
}
/** Hours "this report" and "remaining", worked out from what was typed. */
export function tpiHours(d: AnyRow) {
  const parts = [d.tpiHoursInspection, d.tpiHoursTravel, d.tpiHoursReporting].map(num);
  const total = parts.some(Number.isFinite) ? parts.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0) : NaN;
  const assigned = num(d.tpiHoursAssigned), used = num(d.tpiHoursToDate);
  return { total, remaining: Number.isFinite(assigned) && Number.isFinite(used) ? assigned - used : NaN };
}

// ─── plain-language summaries (written from the results, no AI needed) ────────
type Summary = { text: string; meets: 'Yes' | 'No' | null };
const isRej = (v: unknown) => /^reject/i.test(String(v ?? ''));
const isAcc = (v: unknown) => /^accept/i.test(String(v ?? ''));
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function summaryCI(d: Record<string, any>): Summary {
  const dft = usedRows(d.dftRows), profile = usedRows(d.profileRows), env = usedRows(d.envRows), adh = usedRows(d.adhesionRows);
  if (!dft.length && !profile.length && !env.length && !adh.length) return { text: '', meets: null };
  const u = unitOf(d); const parts: string[] = [];
  parts.push(`Coating inspection was carried out${has(d.examinedItems) ? ` on ${String(d.examinedItems).trim().replace(/\.$/, '')}` : ''}${has(d.examinationStd) ? ` in accordance with ${d.examinationStd}` : ''}.`);
  if (has(d.prepMethod)) parts.push(`Surface preparation: ${d.prepMethod}${has(d.substrateMaterial) ? ` on ${String(d.substrateMaterial).toLowerCase()}` : ''}.`);
  const prof = stats(profile.flatMap(r => DFT_KEYS.map(k => r[k])));
  if (prof) parts.push(`Surface profile readings averaged ${fmt(prof.avg)} ${u}${rangeText(d.profileSpecMin, d.profileSpecMax) ? ` (target ${rangeText(d.profileSpecMin, d.profileSpecMax)} ${u})` : ''}${profile.some(r => isRej(r.acceptReject)) ? ', with one or more locations outside the range' : ''}.`);
  if (env.length) { const bad = env.filter(r => isRej(r.acceptReject)).length; parts.push(bad ? `${bad} of ${plural(env.length, 'environmental reading')} ${bad === 1 ? 'was' : 'were'} outside the limits.` : `${plural(env.length, 'environmental reading')} recorded, all within the limits.`); }
  if (dft.length) {
    const acc = dft.filter(r => isAcc(r.acceptReject)).length, rej = dft.filter(r => isRej(r.acceptReject));
    const all = stats(dft.flatMap(r => DFT_KEYS.map(k => r[k])));
    parts.push(`Dry film thickness was measured at ${plural(dft.length, 'location')}${all ? ` (lowest reading ${fmt(all.min)} ${u}, highest ${fmt(all.max)} ${u})` : ''}. ${rej.length ? `${acc} ${acc === 1 ? 'was' : 'were'} accepted and ${rej.length} rejected: ${rej.map(r => [r.coat, r.location].filter(Boolean).join(' ') || 'location').join('; ')}.` : acc === dft.length ? 'All locations were found acceptable.' : `${acc} of ${dft.length} locations were accepted; the rest have no result recorded.`}`);
  }
  if (adh.length) parts.push(adh.some(r => isRej(r.acceptReject)) ? `${adh.filter(r => isRej(r.acceptReject)).length} of ${plural(adh.length, 'adhesion test')} did not meet the criterion.` : `${plural(adh.length, 'adhesion test')} recorded${adh.map(r => r.rating).filter(Boolean).length ? ` (rating ${adh.map(r => r.rating).filter(Boolean).join(', ')})` : ''}.`);
  const fail = [...dft.map(r => r.acceptReject), ...profile.map(r => r.acceptReject), ...env.map(r => r.acceptReject), ...adh.map(r => r.acceptReject)].some(isRej);
  return { text: parts.join(' '), meets: fail ? 'No' : dft.length ? 'Yes' : null };
}

export function summaryTPI(d: Record<string, any>): Summary {
  const acts = usedRows(d.tpiActivities), concerns = usedRows(d.tpiConcerns);
  if (!acts.length && !concerns.length && !has(d.tpiOutcome)) return { text: '', meets: null };
  const parts: string[] = [];
  parts.push(`${has(d.tpiReportStage) ? `${d.tpiReportStage} inspection` : 'Inspection'} was carried out${has(d.tpiVendor) ? ` at ${d.tpiVendor}` : ''}${has(d.project) ? ` for ${String(d.project).trim().replace(/\.$/, '')}` : ''}.`);
  if (acts.length) parts.push(`${plural(acts.length, 'activity', 'activities')} recorded.`);
  if (concerns.length) { const open = concerns.filter(r => !has(r.resolution)).length; parts.push(`${plural(concerns.length, 'concern')} raised, ${open ? `${open} still open` : 'all resolved'}.`); }
  if (has(d.tpiOutcome)) parts.push(`Outcome: ${d.tpiOutcome}.`);
  const out = String(d.tpiOutcome || '');
  const fail = /^(rejected|not released)/i.test(out);
  return { text: parts.join(' '), meets: fail ? 'No' : /^released/i.test(out) ? 'Yes' : null };
}
