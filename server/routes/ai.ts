import { Router, Response } from 'express';
import { db } from '../db/index';
import { authenticate, requireRole, AuthRequest, isManager, canAccessJob } from '../middleware/auth';
import { adminView, available, saveAdmin, complete, parseJson, PROVIDERS, ProviderId } from '../services/ai';
import { runChecks, Finding, FIXABLE_TEXT, resultsSummary } from '../services/reportChecks';
import { audit } from '../lib/notify';

export const aiRouter = Router();
aiRouter.use(authenticate);

aiRouter.get('/available', async (_req, res) => res.json(await available()));

/* ── admin configuration ── */
aiRouter.get('/settings', requireRole('admin'), async (_req, res) => res.json(await adminView()));
aiRouter.put('/settings', requireRole('admin'), async (req: AuthRequest, res: Response) => {
  await saveAdmin(req.body || {});
  await audit(req.user!.id, 'ai_settings', 'settings', 'ai');
  res.json(await adminView());
});
aiRouter.post('/test', requireRole('admin'), async (req, res: Response) => {
  try {
    const r = await complete(req.body?.provider as ProviderId, 'Reply with the single word: ready', 'Connection test', { maxTokens: 20 });
    res.json({ ok: true, provider: r.provider, model: r.model });
  } catch (e: any) { res.status(400).json({ ok: false, error: e.message }); }
});

/* ── writing assistant ── */
const KINDS: Record<string, string> = {
  scope: 'the SCOPE OF WORK for a nondestructive examination report. State what was examined, the method(s), the extent, and the governing documents given. 2-5 sentences.',
  conclusion: 'the CONCLUSION of an examination report. State the outcome of the examination clearly and factually, referencing the acceptance standard if given. 2-4 sentences.',
  limitations: 'the EXAMINATION LIMITATIONS note. State any access, surface or condition limits factually. 1-3 sentences.',
  description: 'a short item description for an inspection report. 1-2 sentences.',
  job: 'the SCOPE OF WORK for a job order given to technicians and shown to the client. State the work to be performed, locations and methods. 2-5 sentences.',
};

aiRouter.post('/enhance', async (req: AuthRequest, res: Response) => {
  const { text, kind = 'scope', provider, context = {} } = req.body || {};
  if (!KINDS[kind]) return res.status(400).json({ error: 'Unknown text type' });
  const input = String(text || '').trim();
  const ctxHas = Object.values(context || {}).filter(v => v && String(v).trim()).length >= 2;
  if (input.length < 3 && !(ctxHas && ['scope', 'conclusion', 'job', 'limitations'].includes(kind))) return res.status(400).json({ error: 'Type a few words first, then the assistant can improve them.' });
  if (input.length > 4000) return res.status(400).json({ error: 'That text is too long to enhance (4000 characters maximum).' });

  const system = [
    'You are an experienced Level III NDT technical writer (CGSB / ASNT). Rewrite the technician\'s notes into professional report wording.',
    `You are writing ${KINDS[kind]}`,
    'Rules: keep every fact the technician gave; never invent measurements, standards, dates, names, equipment or results; if a detail is missing, leave it out.',
    'Use third person, past tense for work performed, plain precise language. Plain text only: no markdown, no bullet points, no bold, no headings.',
    'Return only the rewritten text.',
  ].join('\n');
  const ctx = Object.entries(context).filter(([, v]) => v).map(([k, v]) => `${k}: ${String(v).slice(0, 200)}`).join('\n');
  try {
    const userMsg = input.length >= 3
      ? `${ctx ? `Report context:\n${ctx}\n\n` : ''}Technician notes:\n${input}`
      : `${ctx}\n\nThe technician has not written anything yet. Write a first draft using only the facts above. Do not add facts that are not listed.`;
    const r = await complete(provider, system, userMsg, { maxTokens: 600 });
    res.json({ text: r.text.replace(/\*\*/g, '').replace(/^["“]|["”]$/g, ''), provider: r.provider, model: r.model });
  } catch (e: any) { res.status(502).json({ error: e.message }); }
});

/* ── report review ── */
function slim(value: any): any {
  if (typeof value === 'string') return value.startsWith('data:') || value.length > 1500 ? '[omitted]' : value;
  if (Array.isArray(value)) return value.slice(0, 120).map(slim);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([k]) => !/signature|image|photo/i.test(k)).map(([k, v]) => [k, slim(v)]));
  return value;
}

aiRouter.post('/review/:reportId', async (req: AuthRequest, res: Response) => {
  const report = await db.get<any>('SELECT * FROM reports WHERE id = ?', [req.params.reportId]);
  if (!report) return res.status(404).json({ error: 'Report not found' });
  if (!isManager(req.user) && report.created_by !== req.user!.id) return res.status(403).json({ error: 'You can only review your own reports' });
  if (!(await canAccessJob(req.user!, report.job_id))) return res.status(403).json({ error: 'No access to this job' });

  // The editor may send the unsaved form so the review matches what is on screen
  const data = (req.body?.data && typeof req.body.data === 'object') ? req.body.data : (report.data || {});
  const findings: Finding[] = await runChecks(report.type, data, report.created_by);
  let ai: any = null; let aiError: string | null = null;

  if ((await available()).default) {
    const system = [
      'You are a senior Level III NDT reviewer checking a technician\'s inspection report before it goes to the client.',
      'Check for: internal consistency (results vs conclusion vs compliance statement), missing or vague information, wording that is unprofessional or ambiguous, mismatches between method and equipment/standard, and anything a client or auditor would question.',
      'Do not repeat trivial empty-field checks that are obvious. Do not invent facts. Be specific and brief.',
      `For "field" use the exact camelCase key from the data when the problem is in one text field (for example ${FIXABLE_TEXT.join(', ')}); otherwise use a short label.`,
      'Respond with JSON only, in this exact shape: {"summary": string (2-3 sentences), "readiness": "ready" | "needs_changes", "findings": [{"severity": "critical"|"warning"|"suggestion", "field": string, "issue": string, "fix": string}]}',
      'Plain text in all strings, no markdown. Maximum 12 findings.',
    ].join('\n');
    try {
      const r = await complete(req.body?.provider, system, `Report type: ${report.type}\nReport data (JSON):\n${JSON.stringify(slim(data)).slice(0, 24000)}`, { json: true, maxTokens: 2200 });
      const parsed = parseJson<any>(r.text);
      ai = { summary: String(parsed.summary || ''), readiness: parsed.readiness === 'ready' ? 'ready' : 'needs_changes', provider: r.provider, model: r.model };
      (parsed.findings || []).slice(0, 12).forEach((x: any) => findings.push({
        severity: ['critical', 'warning', 'suggestion'].includes(x.severity) ? x.severity : 'suggestion',
        field: x.field ? String(x.field) : undefined, issue: String(x.issue || ''), fix: x.fix ? String(x.fix) : undefined, source: 'ai',
      }));
    } catch (e: any) { aiError = e.message; }
  } else aiError = 'No AI provider is connected. Showing automatic checks only.';

  findings.forEach(f => { f.fixable = !!f.field && FIXABLE_TEXT.includes(f.field) && (['scopeOfWork', 'conclusion'].includes(f.field) || !!String(data[f.field] ?? '').trim()); });
  const critical = findings.filter(f => f.severity === 'critical').length;
  const result = { reviewedAt: new Date().toISOString(), critical, warnings: findings.filter(f => f.severity === 'warning').length,
    suggestions: findings.filter(f => f.severity === 'suggestion').length, ai, aiError, findings };
  await db.run('UPDATE reports SET ai_review = ?::jsonb, reviewed_at = now() WHERE id = ?', [JSON.stringify(result), report.id]);
  await audit(req.user!.id, 'ai_review', 'report', report.id, { provider: ai?.provider, critical });
  res.json(result);
});

aiRouter.get('/providers-info', (_req, res) => res.json(Object.entries(PROVIDERS).map(([id, p]) => ({ id, label: p.label, defaultModel: p.defaultModel }))));

/* ── apply a fix: AI rewrites the one affected field and returns the new value ── */
aiRouter.post('/fix/:reportId', async (req: AuthRequest, res: Response) => {
  const report = await db.get<any>('SELECT * FROM reports WHERE id = ?', [req.params.reportId]);
  if (!report) return res.status(404).json({ error: 'Report not found' });
  if (!isManager(req.user) && report.created_by !== req.user!.id) return res.status(403).json({ error: 'You can only change your own reports' });
  const finding = req.body?.finding || {};
  const field = String(finding.field || '');
  if (!FIXABLE_TEXT.includes(field)) return res.status(422).json({ error: 'This one needs a manual change. Open the report and edit the highlighted section.' });
  const data = (req.body?.data && typeof req.body.data === 'object') ? req.body.data : (report.data || {});
  const current = String(data[field] ?? '');

  const system = [
    'You are an experienced Level III NDT technical writer correcting one field of an inspection report.',
    'Rewrite ONLY the requested field so that the reported problem is resolved.',
    'Rules: keep every correct fact; never invent measurements, standards, dates, names, equipment or results; use only the report data given.',
    'Third person, plain precise language, plain text only (no markdown, bullets or bold).',
    'If the problem cannot be solved from the information available, reply {"value": null, "reason": "<short reason>"}.',
    'Otherwise reply with JSON only: {"value": "<new text for the field>", "explanation": "<one short sentence saying what changed>"}',
  ].join('\n');
  const ctx = ['client', 'location', 'project', 'examinationStd', 'acceptanceStd', 'examinedItems', 'meetsCodeReqs'].map(k => data[k] ? `${k}: ${String(data[k]).slice(0, 200)}` : '').filter(Boolean).join('\n');
  try {
    const r = await complete(req.body?.provider, system,
      `Method: ${report.type}\nField to rewrite: ${field}\nCurrent text: ${current || '(empty)'}\nProblem: ${finding.issue || ''}\nSuggested direction: ${finding.fix || ''}\nResults: ${resultsSummary(report.type, data)}\n${ctx}`,
      { json: true, maxTokens: 700 });
    const parsed = parseJson<any>(r.text);
    if (parsed.value === null || parsed.value === undefined || !String(parsed.value).trim()) return res.status(422).json({ error: parsed.reason || 'The assistant could not fix this from the information in the report.' });
    await audit(req.user!.id, 'ai_fix', 'report', report.id, { field });
    res.json({ field, value: String(parsed.value).replace(/\*\*/g, '').trim(), previous: current, explanation: String(parsed.explanation || '') });
  } catch (e: any) { res.status(502).json({ error: e.message }); }
});
