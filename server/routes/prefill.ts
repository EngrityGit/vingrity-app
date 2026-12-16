import { Router, Response } from 'express';
import { db } from '../db/index';
import { authenticate, AuthRequest, canAccessJob } from '../middleware/auth';
import { expiryStatus } from './compliance';
import { nextReportNumber } from '../lib/reportNumber';

export const prefillRouter = Router();
prefillRouter.use(authenticate);

/** Fields that belong to the individual job / examination and must never be copied from an earlier report. */
const NEVER_COPY = new Set([
  'weldRows', 'tmlRows', 'vtRows', 'railRows', 'utVariant', 'scopeOfWork', 'conclusion', 'examinationDate', 'reportNumber', 'jobNumber', 'client', 'location', 'project',
  'clientPO', 'authorSignatures', 'reviewerSignatures', 'meetsCodeReqs', 'examinedItems', 'drawingNumber', 'examLimitations', 'clientRepName',
  // coating and third-party inspection: results of one visit are never copied
  'profileRows', 'envRows', 'dftRows', 'adhesionRows', 'tpiActivities', 'tpiConcerns', 'tpiOutcome', 'tpiDates', 'tpiHoursInspection', 'tpiHoursTravel', 'tpiHoursReporting', 'checklist', 'adhesionAgreedBy', 'adhesionAgreedDate', 'adhesionFracture', 'replicaGrade', 'replicaReading', 'dullSheen', 'dustRemoved', 'waterBreak', 'solventClean', 'zincCut', 'zincBefore', 'zincAfter', 'zincRemoved', 'zincDeducted', 'shimsVerified',
  'prepNote', 'consultantApproval', 'consultantRef', 'solventNote',
]);

/** Map equipment-register categories onto the report fields they fill. */
function fromEquipment(items: any[]): Record<string, any> {
  const out: Record<string, any> = {};
  const first = (cat: string) => items.find(e => e.category === cat);
  const blocks = items.filter(e => e.category === 'Calibration block' || e.category === 'Rail calibration block')
    .map(e => ({ type: e.category === 'Rail calibration block' ? 'Rail block' : (e.model || e.name || 'Calibration block'), serialNumber: e.serial_number || '' }));
  if (blocks.length) (out as any).calBlocks = blocks;
  const ut = first('Flaw detector (UT)') || first('Thickness gauge');
  if (ut) Object.assign(out, { equipMfr: ut.manufacturer || '', equipModel: ut.model || ut.name || '', equipSN: ut.serial_number || '' });
  const probe = first('UT probe / transducer');
  if (probe) Object.assign(out, { probeType: probe.model || probe.name || '', probeSN: probe.serial_number || '' });
  const yoke = first('Yoke / magnetizing equipment');
  if (yoke) Object.assign(out, { magnetizingEquip: yoke.name || '', magnetizingModel: yoke.model || '', magnetizingSN: yoke.serial_number || '' });
  const uv = first('UV / black light');
  if (uv) Object.assign(out, { uvLightMfr: uv.manufacturer || '', uvLightModel: uv.model || uv.name || '', uvLightSN: uv.serial_number || '', uvLightCalDue: uv.cal_due_date || '', blackLightEquip: uv.name || '', blackLightSN: uv.serial_number || '' });
  const lm = first('Light meter');
  if (lm) Object.assign(out, { lightMtrMfr: lm.manufacturer || '', lightMtrModel: lm.model || lm.name || '', lightMtrSN: lm.serial_number || '', lightMtrCalDue: lm.cal_due_date || '', whiteLightEquip: lm.name || '', whiteLightSN: lm.serial_number || '' });
  return out;
}

prefillRouter.get('/', async (req: AuthRequest, res: Response) => {
  const { type, jobId, variant = '' } = req.query as Record<string, string>;
  const u = req.user!;
  const me = await db.get<any>('SELECT name, cert_level, cert_number FROM users WHERE id = ?', [u.id]);
  const data: Record<string, any> = {};

  // 1. setup from the most recent report of this type (own first, then anyone's for standards/procedure)
  const mine = await db.get<any>("SELECT data FROM reports WHERE created_by = ? AND type = ? AND COALESCE(data->>'utVariant', '') = ? ORDER BY created_at DESC LIMIT 1", [u.id, type, variant === 'rail' ? 'rail' : '']);
  const anyone = mine ? null : await db.get<any>("SELECT data FROM reports WHERE type = ? AND status IN ('approved','pending_review') ORDER BY created_at DESC LIMIT 1", [type]);
  let source: 'own' | 'team' | null = null;
  try {
    if (mine) { source = 'own'; for (const [k, v] of Object.entries(mine.data || {})) {
        if (NEVER_COPY.has(k)) continue;
        if (typeof v === 'string' && v.trim()) data[k] = v;
        else if (Array.isArray(v) && v.length && ['probeRows', 'calBlocks', 'coatRows'].includes(k)) data[k] = v;   // probe table and calibration blocks carry over
      } }
    else if (anyone) {
      source = 'team';
      const keep = ['vinProcedure', 'vinProcedureRev', 'vinDocNumber', 'examinationStd', 'acceptanceStd', 'technique', 'testMediumType', 'suspension', 'couplingAgent'];
      const d = anyone.data || {}; keep.forEach(k => { if (typeof d[k] === 'string' && d[k].trim()) data[k] = d[k]; });
    }
  } catch { /* ignore malformed earlier report */ }

  // 2. equipment from the register
  const eq = await db.all<any>(`SELECT * FROM equipment WHERE status = 'in_service' AND (assigned_user_id = ? OR owner_user_id = ?) ORDER BY cal_due_date`, [u.id, u.id]);
  Object.assign(data, Object.fromEntries(Object.entries(fromEquipment(eq)).filter(([, v]) => v && (!Array.isArray(v) || v.length))));
  const today = new Date().toISOString().slice(0, 10);
  const equipmentWarnings = eq.filter(e => e.cal_due_date && e.cal_due_date < today).map(e => `${e.name}${e.serial_number ? ` (S/N ${e.serial_number})` : ''} calibration expired ${e.cal_due_date}`);

  // 3. job and client
  let job: any = null;
  if (jobId && (await canAccessJob(u, jobId))) {
    job = await db.get<any>(`SELECT j.*, c.name AS client_name FROM jobs j LEFT JOIN clients c ON c.id = j.client_id WHERE j.id = ?`, [jobId]);
    if (job) {
      Object.assign(data, { jobNumber: job.job_number, client: job.client_name || '', location: job.location || '', project: job.project || '', clientPO: job.po_number || '' });
      if (job.scope_of_work) data.scopeOfWork = job.scope_of_work;
    }
  }

  // 4. the technician
  Object.assign(data, { technicianName: me?.name || '', technicianCert: me?.cert_level || '', technicianReg: me?.cert_number || '' });

  res.json({ data, source, equipmentWarnings, jobTitle: job?.title || null, expiry: eq.slice(0, 5).map(e => ({ name: e.name, ...expiryStatus(e.cal_due_date) })) });
});

/** Preview of the number the next report will get (not reserved until the draft is saved). */
prefillRouter.get('/next-number', async (req: AuthRequest, res: Response) => {
  const { type = 'MT', date } = req.query as Record<string, string>;
  const me = await db.get<any>('SELECT name FROM users WHERE id = ?', [req.user!.id]);
  res.json({ reportNumber: await nextReportNumber(me?.name || req.user!.name, type, date) });
});
