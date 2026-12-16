import React, { useState } from 'react';
import { Clock } from 'lucide-react';
import { WField, WSelect, WTextarea, SDiv } from './FormFields';
import { RowCards, RowField } from './RowCards';
import type { StepProps } from './CoatingSteps';
import { blankTpiItem, blankTpiActivity, blankTpiConcern, tpiHours, fmt, TPI_OUTCOMES, TPI_STANDARD_ACTIVITIES, Row } from '../lib/coating';
import { api } from '../lib/api';
import { showToast } from './ui';

/** The third-party inspection steps of the report wizard. They follow the inspection report form: 1.0 General to 8.0 Photographs. */
const Wide = ({ children }: { children: React.ReactNode }) => <div className="sm:col-span-2">{children}</div>;

// ── Step 2: 1.0 General ───────────────────────────────────────────────────────
export function TpiDetailsStep({ data: d, set }: StepProps) {
  const f = (key: string, label: string, ph?: string, span?: boolean) => <WField label={label} value={d[key]} onChange={e => set(key)(e.target.value)} placeholder={ph} span={span} />;
  return (
    <>
      <p className="sm:col-span-2 text-[15px]" style={{ color: 'var(--text-secondary)' }}>The client, PO, location and project come from the first step. Fill in the rest of the general section.</p>
      {f('tpiDates', 'Inspection date(s)', 'e.g. October 19-20-21, 2026')}
      <WField label="Supplier / fabricator" value={d.tpiVendor} onChange={e => set('tpiVendor')(e.target.value)} placeholder="Company doing the work" required />
      {f('tpiProjectNo', 'Project number')}
      {f('tpiAssignment', 'Inspection assignment', 'e.g. Sterling Fabrication – TPI (Compass)')}
      {f('tpiContact', 'Contact', 'Name of the contact at the supplier')}
      {f('tpiContactTitle', 'Contact title', 'e.g. Engineer, Owner')}
      {f('tpiPhone', 'Telephone')}
      {f('tpiShipDate', 'Planned ship date', 'e.g. Unknown at this time')}
      <WSelect label="Report stage" value={d.tpiReportStage} onChange={e => set('tpiReportStage')(e.target.value)} options={['Interim', 'Final']} />
    </>
  );
}

// ── Step 3: 2.0 Equipment and 3.0 Activities ──────────────────────────────────
export function TpiActivitiesStep({ data: d, setData }: StepProps) {
  const items: Row[] = d.tpiItems || [], acts: Row[] = d.tpiActivities || [];
  const itemFields: RowField[] = [{ key: 'itemNo', label: 'Item #' }, { key: 'document', label: 'Document # and revision', cols: 3, placeholder: 'e.g. RF0178-V111 Rev. 0' }, { key: 'description', label: 'Description', cols: 4, placeholder: 'e.g. Stage 1 Suction Bottle (12" inlet)' }];
  const actFields: RowField[] = [
    { key: 'text', label: 'What was done', type: 'textarea', cols: 4, placeholder: 'Write it as a sentence, e.g. Verified Material Test Reports against the shop traveler.' },
    { key: 'date', label: 'Update date (optional)', type: 'date', cols: 2 }, { key: 'sub', label: 'Position', type: 'select', options: ['Sub-item'], cols: 2 },
  ];
  const quick = TPI_STANDARD_ACTIVITIES.filter(t => !acts.some(r => r.text === t));
  return (
    <>
      <SDiv label="2.0 Equipment / item description / reference documents" />
      <Wide>
        <RowCards idPrefix="item" title="Items" rows={items} fields={itemFields} blank={blankTpiItem} columns={4} addLabel="Add item"
          empty="Add each item inspected with its drawing or document number." onChange={r => setData(x => ({ ...x, tpiItems: r }))} rowTitle={(r, i) => r.itemNo || `Item ${i + 1}`} />
      </Wide>
      <SDiv label="3.0 Activities performed" />
      <Wide>
        <RowCards idPrefix="act" title="Activities" rows={acts} fields={actFields} blank={() => blankTpiActivity()} columns={4} addLabel="Add activity"
          hint="Items are numbered for you. Choose “Sub-item” to list it as A, B, C under the item above. An update date prints in red, like a progress note."
          empty="Add what you did on this visit." onChange={r => setData(x => ({ ...x, tpiActivities: r }))} rowTitle={(r, i) => `Activity ${i + 1}${r.sub ? ' (sub-item)' : ''}`} />
        {quick.length > 0 && (
          <div className="mt-3">
            <div className="text-[13px] text-[#6a7384] mb-1.5">Quick add</div>
            <div className="flex flex-wrap gap-2">
              {quick.slice(0, 5).map(t => <button key={t} type="button" className="btn-secondary btn-sm !text-left !h-auto py-1.5" onClick={() => setData(x => ({ ...x, tpiActivities: [...(x.tpiActivities || []), blankTpiActivity(t)] }))}>+ {t.length > 52 ? t.slice(0, 50) + '…' : t}</button>)}
            </div>
          </div>
        )}
      </Wide>
    </>
  );
}

// ── Step 4: 4.0 Concerns ──────────────────────────────────────────────────────
export function TpiConcernsStep({ data: d, setData }: StepProps) {
  const fields: RowField[] = [
    { key: 'text', label: 'Concern', type: 'textarea', cols: 4, placeholder: 'What the problem is' },
    { key: 'resolution', label: 'Resolution (when resolved)', type: 'textarea', cols: 4, placeholder: 'What was done about it' }, { key: 'date', label: 'Resolution date', type: 'date', cols: 2 },
  ];
  return (
    <>
      <SDiv label="4.0 Concerns" />
      <Wide>
        <RowCards idPrefix="con" title="Concerns" rows={d.tpiConcerns || []} fields={fields} blank={blankTpiConcern} columns={4} addLabel="Add concern"
          hint="Leave the resolution empty while a concern is open. Add it later when it is closed; it prints in red with the date."
          empty="No concerns? Leave this empty." onChange={r => setData(x => ({ ...x, tpiConcerns: r }))} rowTitle={(r, i) => `Concern ${i + 1}${r.resolution ? ' · resolved' : r.text ? ' · open' : ''}`} />
      </Wide>
    </>
  );
}

// ── Step 5: 5.0 conclusion, 6.0 attachments, 7.0 inspected by and hours ───────
export function TpiOutcomeStep({ data: d, set, setData }: StepProps) {
  const [busy, setBusy] = useState(false);
  const h = tpiHours(d);
  const fillFromTimesheets = async () => {
    if (!d.jobId) { showToast('Choose a job in the first step.', 'error'); return; }
    setBusy(true);
    try {
      const sheets: any[] = await api.getTimesheets({ jobId: d.jobId });
      const hrs = (m: number) => fmt((m || 0) / 60, 2);
      const day = sheets.filter(s => s.workDate === d.examinationDate);
      const sum = (arr: any[], k: string) => arr.reduce((a, s) => a + (s.totals?.[k] || 0), 0);
      setData(x => ({ ...x, tpiHoursInspection: hrs(sum(day, 'workMinutes')), tpiHoursTravel: hrs(sum(day, 'travelMinutes')), tpiHoursToDate: hrs(sum(sheets, 'totalMinutes')) }));
      showToast(sheets.length ? 'Hours filled from the timesheets' : 'No timesheets for this job yet', sheets.length ? 'success' : 'error');
    } catch { showToast('Could not read the timesheets', 'error'); }
    setBusy(false);
  };
  const hf = (key: string, label: string) => <WField label={label} value={d[key]} onChange={e => set(key)(e.target.value)} inputMode="decimal" placeholder="hrs" />;
  return (
    <>
      <WSelect label="Outcome of this visit" value={d.tpiOutcome} onChange={e => set('tpiOutcome')(e.target.value)} options={TPI_OUTCOMES} required span />
      <SDiv label="6.0 List of attachments" />
      <WTextarea label="Attachments" value={d.tpiAttachments} onChange={e => set('tpiAttachments')(e.target.value)} placeholder="Photos, certificates etc." rows={2} span />
      <SDiv label="7.0 Inspected by" />
      <WField label="Function" value={d.tpiFunction} onChange={e => set('tpiFunction')(e.target.value)} placeholder="Third Party Inspector" span />
      <Wide>
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="label !mb-0">Hours</div>
          <button type="button" className="btn-secondary btn-sm" onClick={fillFromTimesheets} disabled={busy}><Clock size={15} />Fill from timesheets</button>
        </div>
      </Wide>
      {hf('tpiHoursInspection', 'Inspection hours this report')}
      {hf('tpiHoursTravel', 'Travel time this report')}
      {hf('tpiHoursReporting', 'Reporting time this report')}
      <div><div className="label">Total hours this report</div><div className="input-field flex items-center bg-[#f4f7fc]">{Number.isFinite(h.total) ? fmt(h.total, 2) : '—'}</div></div>
      {hf('tpiHoursToDate', 'Total hours used to date')}
      {hf('tpiHoursAssigned', 'Total hours assigned')}
      <div className="sm:col-span-2 text-[14px] text-[#6a7384]">Total hours remaining: {Number.isFinite(h.remaining) ? fmt(h.remaining, 2) : 'N/A'}</div>
    </>
  );
}
