import React, { useEffect } from 'react';
import { WField, WSelect, WTextarea, SDiv } from './FormFields';
import { RowCards, RowField } from './RowCards';
import {
  Row, blankProfile, blankEnv, blankCoat, blankDft, blankAdhesion, dftCheck, envCheck, profileCheck, resultOf, fmt, has, unitOf,
  COAT_NAMES, ENV_STAGES, SUBSTRATES, PREP_METHODS, YES_NO, YES_NO_NA, TAPE_GRADES, PROFILE_METHODS, APPLY_METHODS, BACKING, CHECKLIST, ENV_LIMITS_DEFAULT, DEW_MARGIN_C,
} from '../lib/coating';
import { toLocalDate, toLocalTime, cn } from '../utils/helpers';

/** The coating-inspection steps of the report wizard. They follow the field coating inspection form section by section. */
export interface StepProps {
  data: Record<string, any>;
  set: (key: string) => (value: string) => void;
  setData: React.Dispatch<React.SetStateAction<Record<string, any>>>;
}
const Wide = ({ children }: { children: React.ReactNode }) => <div className="sm:col-span-2">{children}</div>;
const nowLocal = () => `${toLocalDate()}T${toLocalTime(new Date())}`;

/** Big tap buttons for Yes / No / N/A style answers. Tapping the chosen answer again clears it. */
export function Seg({ label, value, options, onChange, className }: { label: string; value: string; options: string[]; onChange: (v: string) => void; className?: string }) {
  return (
    <div className={className}>
      {label ? <div className="label">{label}</div> : null}
      <div className="flex gap-1.5" role="group" aria-label={label}>
        {options.map(o => (
          <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(value === o ? '' : o)}
            className={cn('flex-1 min-h-[42px] rounded-lg border text-[14.5px] transition-colors', value === o ? 'bg-[#0071fe] border-[#0071fe] text-white font-medium' : 'bg-white text-[#3d4452] hover:bg-[#f4f7fc]')}
            style={value === o ? undefined : { borderColor: 'var(--border)' }}>{o}</button>
        ))}
      </div>
    </div>
  );
}

// ── Step 2: environmental conditions (form section 1) ─────────────────────────
export function CiConditionsStep({ data: d, set, setData }: StepProps) {
  const fields: RowField[] = [
    { key: 'stage', label: 'Activity', suggestions: ENV_STAGES, cols: 2, placeholder: 'e.g. Abrasion, Tie coat' }, { key: 'dateTime', label: 'Date and time', type: 'datetime', cols: 2 },
    { key: 'ambientTemp', label: 'Air temp.', type: 'number', unit: '°C' }, { key: 'rh', label: 'Humidity', type: 'number', unit: '%' },
    { key: 'surfaceTemp', label: 'Steel temp.', type: 'number', unit: '°C' }, { key: 'acceptReject', label: 'Result', type: 'result' },
  ];
  return (
    <>
      <p className="sm:col-span-2 text-[15px]" style={{ color: 'var(--text-secondary)' }}>Record the readings before each activity (solvent clean, abrasion, each coat). The dew point is worked out for you and the steel must be at least {DEW_MARGIN_C} °C above it.</p>
      <WField label="Thermo-hygrometer / instrument" value={d.envInstrument} onChange={e => set('envInstrument')(e.target.value)} placeholder="Model and serial no." />
      <WField label="Calibration due" type="date" value={d.envCalDue} onChange={e => set('envCalDue')(e.target.value)} />
      <Wide>
        <RowCards idPrefix="env" title="Readings" rows={d.envRows || []} fields={fields} blank={() => ({ ...blankEnv(), dateTime: nowLocal() })} columns={4} addLabel="Add reading"
          empty="Add a reading before each activity."
          onChange={r => setData(x => ({ ...x, envRows: r }))} rowTitle={(r, i) => r.stage || `Reading ${i + 1}`}
          onRowChange={next => (next.manual ? next : { ...next, acceptReject: resultOf(envCheck(next).ok) })}
          chips={r => { const c = envCheck(r); return Number.isFinite(c.dp) ? [{ label: 'Dew point', value: `${fmt(c.dp)} °C`, tone: 'muted' as const }, ...(Number.isFinite(c.delta) ? [{ label: 'Steel above dew point', value: `${fmt(c.delta)} °C`, tone: (c.ok ? 'ok' : 'bad') as 'ok' | 'bad' }] : [])] : []; }}
          note={r => envCheck(r).reason} />
      </Wide>
      <WField label="Limits (printed under the readings)" value={d.envLimits} onChange={e => set('envLimits')(e.target.value)} placeholder={ENV_LIMITS_DEFAULT} span />
    </>
  );
}

// ── Step 3: surface preparation and profile (form sections 2 and 3) ───────────
export function CiPrepStep({ data: d, set, setData }: StepProps) {
  const rows: Row[] = d.profileRows || [];
  const u = unitOf(d);
  const galv = /galvan/i.test(d.substrateMaterial || '');
  useEffect(() => {
    const next = rows.map(r => (r.manual ? r : { ...r, acceptReject: resultOf(profileCheck(r, d.profileSpecMin, d.profileSpecMax).ok) }));
    if (JSON.stringify(next) !== JSON.stringify(rows)) setData(x => ({ ...x, profileRows: next }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.profileSpecMin, d.profileSpecMax]);
  const s = (k: string) => (v: string) => set(k)(v);
  const fields: RowField[] = [
    { key: 'location', label: 'Location', cols: 2, placeholder: 'e.g. Sanded test area' },
    ...(['r1', 'r2', 'r3', 'r4', 'r5'] as const).map((k, i) => ({ key: k, label: `Reading ${i + 1}`, type: 'number' as const, unit: u })), { key: 'acceptReject', label: 'Result', type: 'result' as const },
  ];
  return (
    <>
      <SDiv label="2. Surface preparation" />
      <WSelect label="Substrate" value={d.substrateMaterial} onChange={e => set('substrateMaterial')(e.target.value)} options={SUBSTRATES} />
      <WSelect label="Film thickness unit (profile and DFT)" value={d.coatUnit || 'mils'} onChange={e => set('coatUnit')(e.target.value)} options={['mils', 'µm']} placeholder="mils" />
      <Seg label="Solvent clean performed (SSPC-SP 1)" value={d.solventClean} options={YES_NO_NA} onChange={s('solventClean')} />
      <Seg label="Water break test" value={d.waterBreak} options={['Pass', 'Fail', 'N/A']} onChange={s('waterBreak')} />
      <WField label="Salt test (Bresle), µg/cm²" value={d.saltsResult} onChange={e => set('saltsResult')(e.target.value)} placeholder="Value, or N/A" />
      <WField label="Solvent clean comments" value={d.solventNote} onChange={e => set('solventNote')(e.target.value)} placeholder="e.g. Not performed, contractor not working" />
      <WField label="Method" list="ci-prep-methods" value={d.prepMethod} onChange={e => set('prepMethod')(e.target.value)} placeholder="Choose or type, e.g. Mech. abrasion 100 grit" span />
      <datalist id="ci-prep-methods">{PREP_METHODS.map(m => <option key={m} value={m} />)}</datalist>
      <WField label="Deviation / note" value={d.prepNote} onChange={e => set('prepNote')(e.target.value)} placeholder="e.g. DEVIATION, NOT SSPC-SP 16" />
      <Seg label="Consultant approval on file" value={d.consultantApproval} options={YES_NO} onChange={s('consultantApproval')} />
      <WField label="Approval reference" value={d.consultantRef} onChange={e => set('consultantRef')(e.target.value)} placeholder="e.g. Email from consultant, pending" span />
      <Seg label="Dull & sheen free" value={d.dullSheen} options={YES_NO} onChange={s('dullSheen')} />
      <Seg label="Dust removed" value={d.dustRemoved} options={YES_NO} onChange={s('dustRemoved')} />
      {galv && <>
        <Seg label="Zinc cut to steel" value={d.zincCut} options={YES_NO} onChange={s('zincCut')} />
        <div />
        <WField label={`Zinc before, average (${u})`} value={d.zincBefore} onChange={e => set('zincBefore')(e.target.value)} inputMode="decimal" />
        <WField label={`Zinc after (${u})`} value={d.zincAfter} onChange={e => set('zincAfter')(e.target.value)} inputMode="decimal" />
        <WField label={`Zinc removed (${u})`} value={d.zincRemoved} onChange={e => set('zincRemoved')(e.target.value)} inputMode="decimal" />
      </>}

      <SDiv label="3. Surface profile" />
      <WField label="Target profile" value={d.profileTarget} onChange={e => set('profileTarget')(e.target.value)} placeholder="e.g. ~1.0 mil (25 µm) per coating manufacturer" span />
      <WSelect label="Replica tape grade" value={d.profileTape} onChange={e => set('profileTape')(e.target.value)} options={TAPE_GRADES} />
      <WSelect label="Method" value={d.profileMethod} onChange={e => set('profileMethod')(e.target.value)} options={PROFILE_METHODS} />
      <WField label="Micrometer serial no." value={d.profileGaugeSN} onChange={e => set('profileGaugeSN')(e.target.value)} />
      <WField label="Calibration expires" type="date" value={d.profileCalDue} onChange={e => set('profileCalDue')(e.target.value)} />
      <WSelect label="2.0 mil backing subtracted" value={d.profileBacking} onChange={e => set('profileBacking')(e.target.value)} options={BACKING} />
      <div />
      <WField label={`Target range, minimum (${u}, optional)`} value={d.profileSpecMin} onChange={e => set('profileSpecMin')(e.target.value)} inputMode="decimal" />
      <WField label={`Target range, maximum (${u}, optional)`} value={d.profileSpecMax} onChange={e => set('profileSpecMax')(e.target.value)} inputMode="decimal" />
      <Wide>
        <RowCards idPrefix="prof" title="Profile readings" rows={rows} fields={fields} blank={blankProfile} columns={4} addLabel="Add location"
          empty="Add each location tested with up to five readings. Enter a target range above to get an automatic result."
          onChange={r => setData(x => ({ ...x, profileRows: r }))} rowTitle={(r, i) => r.location || `Location ${i + 1}`}
          onRowChange={next => (next.manual ? next : { ...next, acceptReject: resultOf(profileCheck(next, d.profileSpecMin, d.profileSpecMax).ok) })}
          chips={r => { const c = profileCheck(r, d.profileSpecMin, d.profileSpecMax); return c.s ? [{ label: 'Average', value: `${fmt(c.s.avg)} ${u}`, tone: c.ok === null ? 'muted' : c.ok ? 'ok' : 'bad' }] : []; }}
          note={r => profileCheck(r, d.profileSpecMin, d.profileSpecMax).reason} />
      </Wide>
      <WField label="Replica tape grade (affixed to the report)" value={d.replicaGrade} onChange={e => set('replicaGrade')(e.target.value)} placeholder="Add the tape photo in Photos" />
      <WField label={`Replica tape reading (${u})`} value={d.replicaReading} onChange={e => set('replicaReading')(e.target.value)} inputMode="decimal" />
    </>
  );
}

// ── Step 4: coating application and DFT (form section 4) ──────────────────────
export function CiSystemStep({ data: d, set, setData }: StepProps) {
  const u = unitOf(d);
  const coats: Row[] = d.coatRows || [];
  const methods: string[] = Array.isArray(d.applyMethods) ? d.applyMethods : [];
  const toggle = (m: string) => setData(x => ({ ...x, applyMethods: methods.includes(m) ? methods.filter(y => y !== m) : [...methods, m] }));
  const coatFields: RowField[] = [
    { key: 'coat', label: 'Coat', suggestions: COAT_NAMES, placeholder: 'e.g. Tie coat' }, { key: 'product', label: 'Coating applied', cols: 3, placeholder: 'Product name' },
    { key: 'batchA', label: 'Batch A' }, { key: 'batchB', label: 'Batch B' }, { key: 'expiry', label: 'Expiry', type: 'date' }, { key: 'colour', label: 'Colour' },
    { key: 'specMin', label: 'Required min.', type: 'number', unit: u }, { key: 'specMax', label: 'Required max.', type: 'number', unit: u },
  ];
  const coatNames = Array.from(new Set([...coats.map(c => c.coat).filter(Boolean), ...COAT_NAMES]));
  const specFor = (coat: string) => coats.find(c => c.coat === coat && (has(c.specMin) || has(c.specMax)));
  const dftFields: RowField[] = [
    { key: 'location', label: 'Location', cols: 2, placeholder: 'e.g. Test area' }, { key: 'coat', label: 'Coat', type: 'select', options: coatNames, cols: 2 },
    ...(['r1', 'r2', 'r3', 'r4', 'r5'] as const).map((k, i) => ({ key: k, label: `Reading ${i + 1}`, type: 'number' as const, unit: u })),
    { key: 'specMin', label: 'Required min.', type: 'number', unit: u }, { key: 'specMax', label: 'Required max.', type: 'number', unit: u }, { key: 'acceptReject', label: 'Result', type: 'result' },
  ];
  const recalc = (r: Row): Row => (r.manual ? r : { ...r, acceptReject: resultOf(dftCheck(r).ok) });
  return (
    <>
      <SDiv label="4. Coating application" />
      <Wide>
        <div className="label">Applied by</div>
        <div className="flex flex-wrap gap-2">
          {APPLY_METHODS.map(m => <button key={m} type="button" aria-pressed={methods.includes(m)} onClick={() => toggle(m)}
            className={cn('px-3 min-h-[40px] rounded-full border text-[14px]', methods.includes(m) ? 'bg-[#0071fe] border-[#0071fe] text-white' : 'bg-white text-[#3d4452]')} style={methods.includes(m) ? undefined : { borderColor: 'var(--border)' }}>{m}</button>)}
        </div>
      </Wide>
      <WField label="Application note" value={d.applyNote} onChange={e => set('applyNote')(e.target.value)} placeholder="e.g. Spraying not permitted on this project" span />
      <Wide>
        <RowCards idPrefix="coat" title="Coats" rows={coats} fields={coatFields} blank={() => blankCoat()} columns={4} addLabel="Add coat"
          empty="Add each coat with its product, batch numbers and required film thickness."
          onChange={r => setData(x => ({ ...x, coatRows: r }))} rowTitle={(r, i) => [r.coat, r.product].filter(Boolean).join(' · ') || `Coat ${i + 1}`}
          extra={coats.length === 0 ? <button type="button" className="btn-secondary btn-sm" onClick={() => setData(x => ({ ...x, coatRows: ['Tie coat', 'Topcoat 1', 'Topcoat 2'].map(c => blankCoat(c)) }))}>Add tie coat and two topcoats</button> : null} />
      </Wide>
      <SDiv label="DFT gauge and readings" />
      <WField label="DFT gauge make / serial" value={d.dftGauge} onChange={e => set('dftGauge')(e.target.value)} placeholder="e.g. PosiTector 6000, SN 123456" />
      <WField label="Calibration date" type="date" value={d.dftCalDue} onChange={e => set('dftCalDue')(e.target.value)} />
      <Seg label="Shims verified this shift" value={d.shimsVerified} options={YES_NO} onChange={v => set('shimsVerified')(v)} />
      <WField label={`Zinc deducted (${u})`} value={d.zincDeducted} onChange={e => set('zincDeducted')(e.target.value)} placeholder="e.g. 8.2 baseline average, this visit" />
      <Wide>
        <RowCards idPrefix="dft" title="DFT readings" rows={d.dftRows || []} fields={dftFields} blank={() => blankDft()} columns={4} addLabel="Add location"
          empty="Add each location with up to five readings. The required range comes from the coat above."
          onChange={r => setData(x => ({ ...x, dftRows: r }))} rowTitle={(r, i) => [r.coat, r.location].filter(Boolean).join(' · ') || `Location ${i + 1}`}
          onRowChange={(next, prev, key) => {
            let n = next;
            if (key === 'coat') { const sp = specFor(next.coat); if (sp) n = { ...n, specMin: sp.specMin, specMax: sp.specMax }; }
            return recalc(n);
          }}
          chips={r => { const c = dftCheck(r); return c.s ? [{ label: 'Average', value: `${fmt(c.s.avg)} ${u}`, tone: c.ok === null ? 'muted' : c.ok ? 'ok' : 'bad' }, { label: 'Low', value: fmt(c.s.min), tone: 'muted' }, { label: 'High', value: fmt(c.s.max), tone: 'muted' }] : []; }}
          note={r => dftCheck(r).reason} />
      </Wide>
    </>
  );
}

// ── Step 5: adhesion test and verification checklist (form sections 5 and 6) ──
export function CiTestsStep({ data: d, set, setData }: StepProps) {
  const coatNames = Array.from(new Set([...(d.coatRows || []).map((c: Row) => c.coat).filter(Boolean), ...COAT_NAMES]));
  const fields: RowField[] = [
    { key: 'location', label: 'Location', cols: 2 }, { key: 'coat', label: 'Coat tested', type: 'select', options: coatNames }, { key: 'cure', label: 'Cure', placeholder: 'e.g. 10+', unit: 'days' },
    { key: 'rating', label: 'Rating (5A–0A)', placeholder: 'e.g. 4A' }, { key: 'criterion', label: 'Criterion', placeholder: 'e.g. 4A min.' }, { key: 'acceptReject', label: 'Result', type: 'result' },
  ];
  const cl: Record<string, string> = d.checklist || {};
  const setCl = (k: string, v: string) => setData(x => ({ ...x, checklist: { ...(x.checklist || {}), [k]: v } }));
  return (
    <>
      <SDiv label="5. Adhesion test" />
      <WField label="Method" value={d.adhesionMethod} onChange={e => set('adhesionMethod')(e.target.value)} placeholder="e.g. ASTM D 3359 Method A (X-cut), tie coat only" span />
      <Wide>
        <RowCards idPrefix="adh" title="Adhesion results" rows={d.adhesionRows || []} fields={fields} blank={blankAdhesion} columns={3} addLabel="Add test"
          empty="No adhesion test? Leave this empty."
          onChange={r => setData(x => ({ ...x, adhesionRows: r }))} rowTitle={(r, i) => r.location || `Test ${i + 1}`} />
      </Wide>
      <WField label="Acceptance criterion agreed in writing by" value={d.adhesionAgreedBy} onChange={e => set('adhesionAgreedBy')(e.target.value)} />
      <WField label="Date agreed" type="date" value={d.adhesionAgreedDate} onChange={e => set('adhesionAgreedDate')(e.target.value)} />
      <WField label="Fracture mode" value={d.adhesionFracture} onChange={e => set('adhesionFracture')(e.target.value)} span />

      <SDiv label="6. Verification checklist" />
      <Wide>
        <div className="rounded-lg border divide-y bg-white" style={{ borderColor: 'var(--border)' }}>
          {CHECKLIST.map(it => (
            <div key={it.key} className="p-3 sm:flex sm:items-center sm:justify-between gap-4">
              <div className="text-[15px] mb-2 sm:mb-0">{it.label}</div>
              <div className="sm:w-60 shrink-0"><Seg label="" value={cl[it.key] || ''} options={it.noNa ? ['Y', 'N'] : ['Y', 'N', 'NA']} onChange={v => setCl(it.key, v)} /></div>
            </div>
          ))}
        </div>
      </Wide>
    </>
  );
}
