import { db } from '../db/index';

export interface Finding { severity: 'critical' | 'warning' | 'suggestion'; field?: string; issue: string; fix?: string; source: 'checks' | 'ai'; fixable?: boolean }

const blank = (v: unknown) => v === undefined || v === null || String(v).trim() === '';

/** Deterministic checks that run with or without an AI provider. */
export async function runChecks(type: string, data: Record<string, any>, technicianId?: string): Promise<Finding[]> {
  const f: Finding[] = [];
  const add = (severity: Finding['severity'], field: string | undefined, issue: string, fix?: string) => f.push({ severity, field, issue, fix, source: 'checks' });

  const required: [string, string][] = [
    ['client', 'Client'], ['location', 'Work location'], ['examinationDate', 'Examination date'],
    ['examinationStd', 'Examination standard'], ['acceptanceStd', 'Acceptance standard'],
    ['scopeOfWork', 'Scope of work'], ['conclusion', 'Conclusion'], ['technicianName', 'Technician name'],
  ];
  for (const [k, label] of required) if (blank(data[k])) add('critical', k, `${label} is empty.`, `Complete the ${label.toLowerCase()} before submitting.`);
  if (blank(data.jobNumber)) add('warning', 'jobNumber', 'Job number is empty.');
  if (blank(data.technicianCert)) add('warning', 'technicianCert', 'Technician certification level is empty.', 'Add the certification level and registration number.');

  const rail = type === 'UT' && data.utVariant === 'rail';
  const rows: any[] = type === 'CI' ? [...(data.dftRows || []), ...(data.profileRows || []), ...(data.adhesionRows || [])] : type === 'TPI' ? (data.tpiActivities || []) : rail ? (data.railRows || []) : type === 'UT' ? [...(data.weldRows || []), ...(data.tmlRows || [])] : (data.weldRows || []);
  if (!rows.length) add('critical', 'weldRows', 'No examination results are recorded.', 'Add at least one result line.');
  if (type === 'UT' && !(data.calBlocks || []).some((b: any) => String(b?.type || '').trim())) add('warning', 'calBlocks', 'No calibration block is recorded.', 'Add the calibration block (and rail block for rail welds) with its serial number.');
  if (rail && !(data.probeRows || []).length) add('warning', 'probeRows', 'No probe and technique details are recorded.', 'Add each probe with its angle, reference reflector and gain settings.');
  if (rail) rows.forEach((r, i) => { if (String(r?.weldId || '').trim() && !r.photoRef) add('warning', 'results', `Rail weld ${r.weldId} has no photo.`, 'Take a photo of the weld marking for each result.'); });
  const exam = data.examinationDate ? new Date(data.examinationDate) : null;
  if (type === 'CI') {
    if (!(data.coatRows || []).some((c: any) => String(c?.product || '').trim())) add('warning', 'coatRows', 'No coating product is recorded.', 'Add the primer / intermediate / topcoat with product name and batch number.');
    if (!(data.dftRows || []).some((r: any) => String(r?.r1 ?? '').trim())) add('critical', 'dftRows', 'No dry film thickness readings are recorded.', 'Add the DFT readings for each coat.');
    if (blank(data.dftGauge)) add('warning', 'dftGauge', 'The DFT gauge is not recorded.', 'Add the gauge model and serial number.');
    if (exam && data.dftCalDue && new Date(data.dftCalDue) < exam) add('critical', 'dftCalDue', `DFT gauge calibration was due ${data.dftCalDue}, before the inspection date.`, 'Use a calibrated gauge or correct the date.');
    (data.envRows || []).forEach((r: any, i: number) => { if (String(r?.acceptReject || '').toLowerCase() === 'reject') add('warning', 'envRows', `Environmental reading ${i + 1} is outside the limits (surface temperature must be at least 3 °C above the dew point).`, 'Record what was done (application delayed, heaters used).'); });
  }
  if (type === 'TPI') {
    if (blank(data.tpiOutcome)) add('critical', 'tpiOutcome', 'The inspection outcome (released, held, rejected) is empty.', 'Choose the outcome before submitting.');
    if (blank(data.tpiVendor)) add('warning', 'tpiVendor', 'The fabricator / vendor is empty.');
    if (/^(rejected|not released)/i.test(String(data.tpiOutcome || '')) && !(data.tpiConcerns || []).some((n: any) => String(n?.text || '').trim())) add('warning', 'tpiConcerns', 'The item is not released but no concern is recorded.', 'Record the concern and what is needed to resolve it.');
  }
  let rejects = 0;
  rows.forEach((r, i) => {
    const n = i + 1; const id = r.weldId || r.tmlId || r.location || r.activity || `line ${n}`;
    if (blank(r.acceptReject)) add('critical', 'results', `Result line ${n} (${id}) has no Accept / Reject decision.`);
    if (String(r.acceptReject).toLowerCase() === 'reject') {
      rejects++;
      if (blank(r.comments)) add('warning', 'results', `Rejected item ${id} has no comment describing the indication.`, 'Describe the indication type, size and location.');
    }
    if ((r.weldId !== undefined) && blank(r.weldId)) add('warning', 'results', `Result line ${n} has no weld / item ID.`);
  });
  if (rejects && /^yes$/i.test(String(data.meetsCodeReqs || ''))) add('critical', 'meetsCodeReqs', `The report states code compliance, but ${rejects} item(s) are rejected.`, 'Change the compliance statement or revisit the results.');
  if (rejects && /\b(all|no rejectable|satisfactory|acceptable)\b/i.test(String(data.conclusion || '')) && !/reject/i.test(String(data.conclusion))) {
    add('warning', 'conclusion', 'The conclusion reads as fully acceptable although rejected items are listed.', 'Mention the rejected items and the follow-up action in the conclusion.');
  }

  // Calibration dates recorded on the report itself
  for (const [k, label] of [['uvLightCalDue', 'UV light'], ['lightMtrCalDue', 'Light meter']] as const) {
    if (exam && data[k] && new Date(data[k]) < exam) add('critical', k, `${label} calibration was due ${data[k]}, before the examination date.`, 'Use calibrated equipment or correct the date.');
  }

  // Calibration status in the equipment register for the technician
  if (technicianId && exam) {
    const day = exam.toISOString().slice(0, 10);
    const lapsed = await db.all<any>(`SELECT name, serial_number, cal_due_date FROM equipment
      WHERE status = 'in_service' AND (assigned_user_id = ? OR owner_user_id = ?) AND cal_due_date IS NOT NULL AND cal_due_date < ?::date`, [technicianId, technicianId, day]);
    lapsed.forEach(e => add('warning', 'equipment', `Register shows ${e.name}${e.serial_number ? ` (S/N ${e.serial_number})` : ''} was out of calibration on ${day} (due ${e.cal_due_date}).`, 'Confirm this item was not used for this examination.'));
  }
  return f;
}

/** Fields the AI is allowed to rewrite on the user's behalf. */
export const FIXABLE_TEXT = ['scopeOfWork', 'conclusion', 'examLimitations', 'examinedItems', 'project', 'location', 'surfacePrepComments'];

export function resultsSummary(type: string, data: Record<string, any>): string {
  const rows: any[] = type === 'UT' && data.utVariant === 'rail' ? (data.railRows || []) : type === 'UT' ? [...(data.weldRows || []), ...(data.tmlRows || [])] : type === 'VT' ? (data.vtRows?.length ? data.vtRows : data.weldRows || []) : (data.weldRows || []);
  const used = rows.filter(r => Object.values(r).some(v => String(v ?? '').trim()));
  const rej = used.filter(r => /^reject/i.test(String(r.acceptReject || '')));
  const acc = used.filter(r => /^accept/i.test(String(r.acceptReject || '')));
  const id = (r: any) => r.weldId || r.tmlId || r.itemNo || 'item';
  return `${used.length} item(s) examined: ${acc.length} accepted, ${rej.length} rejected${rej.length ? ` (${rej.map(r => `${id(r)}${r.comments ? ': ' + r.comments : ''}`).join('; ')})` : ''}.`;
}
