import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ShieldCheck, PenTool, Trash2, Plus, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { Input, Select, Textarea, showToast, SectionHeader, Tabs, Notice, Badge, PageLoader, Spinner } from '../components/ui';
import { SignatureEditor } from '../components/DigitalSignature';
import { CERT_LEVELS, CHIP, roleLabel } from '../utils/helpers';

const Card = ({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) => (
  <section className="card max-w-6xl"><h2 className="section-title">{title}</h2>{desc && <p className="text-[14.5px] text-[#6a7384] mt-1">{desc}</p>}<div className="mt-5">{children}</div></section>
);

function Profile() {
  const { user, refreshUser } = useAuthStore();
  const [f, setF] = useState({ name: user?.name || '', phone: user?.phone || '', certLevel: user?.certLevel || '', certNumber: user?.certNumber || '', companyName: user?.companyName || '', employmentType: user?.employmentType || 'employee' });
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<any>) => setF(v => ({ ...v, [k]: e.target.value }));
  const save = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); try { await api.updateProfile(f); await refreshUser(); showToast('Profile saved'); } catch (er: any) { showToast(er.message, 'error'); } setBusy(false); };
  return (
    <Card title="Your profile" desc="Your name and certification appear on the reports you write.">
      <form onSubmit={save} className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <Input label="Full name" value={f.name} onChange={set('name')} required />
          <Input label="Email" value={user?.email || ''} disabled hint="Contact an administrator to change your email." />
          <Input label="Phone" value={f.phone} onChange={set('phone')} />
          <Select label="Certification level" value={f.certLevel} onChange={set('certLevel')}><option value="">None</option>{CERT_LEVELS.map(l => <option key={l}>{l}</option>)}</Select>
          <Input label="Certification / registration number" value={f.certNumber} onChange={set('certNumber')} />
          <Select label="I work as" value={f.employmentType} onChange={set('employmentType')}><option value="employee">Employee</option><option value="contractor">Contractor</option></Select>
          {f.employmentType === 'contractor' && <Input label="My company" value={f.companyName} onChange={set('companyName')} />}
        </div>
        <p className="text-[13.5px] text-[#6a7384]">Role: {roleLabel(user?.role)}</p>
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
      </form>
    </Card>
  );
}

function SavedSignature() {
  const { user } = useAuthStore();
  const [saved, setSaved] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api.getSignature()
      .then(r => {
        setSaved(r.signature);
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  if (!loaded) return null;

  const roleText = [user?.certLevel, user?.certNumber && `Reg. ${user?.certNumber}`].filter(Boolean).join(' · ') || 'NDT Technician Level II';
  const orgName = user?.companyName || 'Vingrity NDT & Technical Inc.';

  const handleSave = async (sig: any) => {
    try {
      await api.saveSignature(sig.signatureDataUrl);
      setSaved(sig.signatureDataUrl);
      setEditing(false);
      showToast('Digital signature saved');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleRemove = async () => {
    try {
      await api.saveSignature(null);
      setSaved(null);
      showToast('Digital signature removed');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  return (
    <Card
      title="Your digital signature"
      desc="Create and store your official digital signature. You can pick cursive signature fonts, draw on canvas, upload an image, and enable a verified digital timestamp badge. It automatically applies when signing reports."
    >
      <div className="space-y-4 max-w-xl">
        {/* Existing Saved Signature Preview */}
        {saved && !editing && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#dfe5f0] bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#dfe5f0]">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0071fe]">
                  <ShieldCheck size={16} /> Saved Digital Signature
                </div>
                <Badge className={CHIP.green}>Active on reports</Badge>
              </div>
              <div className="flex items-center justify-center p-3 bg-[#f8fafc] rounded-xl border border-[#e2e8f0] min-h-[96px]">
                <img src={saved} alt="Your saved digital signature" className="max-h-24 max-w-full object-contain" />
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                className="btn-primary flex items-center gap-2"
                onClick={() => setEditing(true)}
              >
                <RefreshCw size={14} /> Update digital signature
              </button>
              <button
                type="button"
                className="btn-danger flex items-center gap-1.5"
                onClick={handleRemove}
              >
                <Trash2 size={14} /> Remove signature
              </button>
            </div>
          </div>
        )}

        {/* Empty State */}
        {!saved && !editing && (
          <div className="border-2 border-dashed border-[#dfe5f0] rounded-2xl p-7 text-center">
            <PenTool size={28} className="mx-auto text-[#0071fe] mb-2" />
            <h3 className="text-sm font-semibold text-[#1b1b1b]">No signature on file</h3>
            <p className="text-xs text-[#6a7384] mt-1 max-w-sm mx-auto">
              Configure your digital signature now to quickly sign examination reports with one tap.
            </p>
            <button
              type="button"
              className="btn-primary mt-4 inline-flex items-center gap-2 text-xs"
              onClick={() => setEditing(true)}
            >
              <Plus size={14} /> Create digital signature
            </button>
          </div>
        )}

        {/* Digital Signature Creator/Editor */}
        {editing && (
          <div className="space-y-3">
            <SignatureEditor
              sig={{
                signerName: user?.name || '',
                signerRole: roleText,
                signerEmail: user?.email || '',
                signerPhone: user?.phone || '',
                organization: orgName,
              }}
              mode={user?.role === 'supervisor' || user?.role === 'admin' ? 'reviewer' : 'author'}
              defaultOrg={orgName}
              onSave={handleSave}
              onCancel={() => setEditing(false)}
            />
          </div>
        )}
      </div>
    </Card>
  );
}

function Security() {
  const { refreshUser } = useAuthStore();
  const [p, setP] = useState({ currentPassword: '', newPassword: '', confirm: '' }); const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (p.newPassword !== p.confirm) return showToast('The new passwords do not match', 'error');
    setBusy(true);
    try { await api.changePassword({ currentPassword: p.currentPassword, newPassword: p.newPassword }); await refreshUser(); showToast('Password changed'); setP({ currentPassword: '', newPassword: '', confirm: '' }); }
    catch (er: any) { showToast(er.message, 'error'); }
    setBusy(false);
  };
  return (
    <Card title="Password" desc="Use at least 8 characters, with a letter and a number.">
      <form onSubmit={save} className="space-y-4 max-w-md">
        <Input label="Current password" type="password" value={p.currentPassword} onChange={e => setP({ ...p, currentPassword: e.target.value })} autoComplete="current-password" required />
        <Input label="New password" type="password" value={p.newPassword} onChange={e => setP({ ...p, newPassword: e.target.value })} autoComplete="new-password" required />
        <Input label="Confirm new password" type="password" value={p.confirm} onChange={e => setP({ ...p, confirm: e.target.value })} autoComplete="new-password" required />
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
      </form>
    </Card>
  );
}

function Company() {
  const [c, setC] = useState<any>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { api.getCompany().then(setC); }, []);
  if (!c) return <PageLoader />;
  const set = (k: string) => (e: React.ChangeEvent<any>) => setC((v: any) => ({ ...v, [k]: e.target.value }));
  const save = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); try { setC(await api.saveCompany(c)); showToast('Company details saved'); } catch (er: any) { showToast(er.message, 'error'); } setBusy(false); };
  return (
    <Card title="Company details" desc="These details appear in the header and footer of every report and in emails.">
      <form onSubmit={save} className="space-y-4">
        <Input label="Company name" value={c.name} onChange={set('name')} required />
        <Input label="Address" value={c.address} onChange={set('address')} />
        <div className="grid sm:grid-cols-2 gap-4"><Input label="Phone" value={c.phone} onChange={set('phone')} /><Input label="Email" value={c.email} onChange={set('email')} /><Input label="Website" value={c.website} onChange={set('website')} /><Input label="Tagline (optional)" value={c.tagline} onChange={set('tagline')} /></div>
        <Input label="Certifications line (optional)" value={c.certifications} onChange={set('certifications')} hint="Shown under the company address on reports." />
        <Textarea label="Report footer note" value={c.disclaimer} onChange={set('disclaimer')} className="[&_textarea]:min-h-[84px]" />
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Card>
  );
}

function Access() {
  const [s, setS] = useState<any>(null); const [running, setRunning] = useState(false);
  useEffect(() => { api.getSystem().then(setS); }, []);
  if (!s) return <PageLoader />;
  return (
    <div className="space-y-6">
      <Card title="Sign-up" desc="Choose how new people can get an account.">
        <div className="space-y-3">
          {[['request_access', 'Invitations and access requests', 'Anyone can request access. An administrator approves each request.'], ['invite_only', 'Invitation only', 'Only people you invite by email can create an account.']].map(([id, t, d]) => (
            <label key={id} className={`flex gap-3 p-4 rounded-lg border cursor-pointer ${s.signupMode === id ? 'border-[#0071fe] bg-[#f2f8ff]' : 'border-[#e2e7f1]'}`}>
              <input type="radio" name="mode" className="mt-1 accent-[#0071fe]" checked={s.signupMode === id} onChange={async () => { await api.saveAccess(id); setS({ ...s, signupMode: id }); showToast('Saved'); }} />
              <span><span className="block text-[15px] font-medium">{t}</span><span className="block text-[14px] text-[#6a7384]">{d}</span></span>
            </label>))}
        </div>
      </Card>
      <Card title="Email and reminders" desc="Invitations, password resets and calibration reminders are sent by email.">
        <p className="mb-3 flex items-center gap-2 text-[15px]">Email sending: {s.mailConfigured ? <Badge className={CHIP.green}>Connected</Badge> : <Badge className={CHIP.amber}>Not set up</Badge>}</p>
        {!s.mailConfigured && <Notice tone="warn">Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM in the server environment. Until then, reminders appear inside the app only and invitation links can be copied.</Notice>}
        <p className="text-[14.5px] text-[#3d4452] mt-4">Reminders go out automatically 30, 14, 7, 3 and 1 day before a calibration or ticket expires, on the day, and weekly once overdue. Administrators are also told when something is within a week or overdue.</p>
        <button className="btn-secondary mt-4" disabled={running} onClick={async () => { setRunning(true); try { const r = await api.runReminders(); showToast(r.sent ? `${r.sent} reminder(s) sent` : 'No new reminders are due', 'info'); } catch (e: any) { showToast(e.message, 'error'); } setRunning(false); }}>{running ? 'Checking…' : 'Check for reminders now'}</button>
      </Card>
    </div>
  );
}

function AI() {
  const [s, setS] = useState<any>(null); const [keys, setKeys] = useState<Record<string, string>>({}); const [models, setModels] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(''); const [test, setTest] = useState<Record<string, { ok: boolean; text: string }>>({});
  const load = () => api.aiSettings().then(x => { setS(x); setModels(Object.fromEntries(x.providers.map((p: any) => [p.id, p.model]))); });
  useEffect(() => { load(); }, []);
  if (!s) return <PageLoader />;

  const save = async (id: string, extra: any = {}) => {
    setBusy(id);
    try { await api.saveAiSettings({ providers: { [id]: { model: models[id], apiKey: keys[id] || undefined, ...extra } } }); setKeys(k => ({ ...k, [id]: '' })); await load(); showToast('Saved'); }
    catch (e: any) { showToast(e.message, 'error'); }
    setBusy('');
  };
  const runTest = async (id: string) => {
    setBusy('t' + id);
    const r = await api.testAi(id).catch((e: any) => ({ ok: false, error: e.message } as any));
    setTest(t => ({ ...t, [id]: { ok: r.ok, text: r.ok ? `Working (${r.model})` : r.error } })); setBusy('');
  };

  return (
    <div className="space-y-6">
      <Card title="AI assistant" desc="Connect one or more providers. The assistant reviews reports before submission and improves the wording of scope of work, conclusions and job descriptions. Keys are stored encrypted on your server and are never shown again.">
        <Select label="Default provider" value={s.default} onChange={async e => { await api.saveAiSettings({ default: e.target.value }); load(); }} className="max-w-xs">
          {s.providers.map((p: any) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </Select>
      </Card>
      {s.providers.map((p: any) => (
        <Card key={p.id} title={p.label}>
          <div className="flex items-center gap-2 -mt-3 mb-4">{p.hasKey ? <Badge className={CHIP.green}>Key {p.keySource === 'environment' ? 'set in server environment' : 'saved'}</Badge> : <Badge className={CHIP.grey}>No key</Badge>}</div>
          <div className="space-y-4 max-w-md">
            <Input label={p.hasKey ? 'Replace API key' : 'API key'} type="password" value={keys[p.id] || ''} onChange={e => setKeys({ ...keys, [p.id]: e.target.value })} placeholder={p.hasKey ? 'Leave empty to keep the current key' : 'Paste your key'} autoComplete="off" />
            <Input label="Model" value={models[p.id] || ''} onChange={e => setModels({ ...models, [p.id]: e.target.value })} hint={`Suggested: ${p.defaultModel}. Use any model your key can access.`} />
            <label className="flex items-center gap-3 text-[15px]"><input type="checkbox" className="w-[18px] h-[18px] accent-[#0071fe]" checked={p.enabled} onChange={e => save(p.id, { enabled: e.target.checked })} />Available to the team</label>
            {test[p.id] && <Notice tone={test[p.id].ok ? 'success' : 'error'}>{test[p.id].text}</Notice>}
            <div className="flex flex-wrap gap-3">
              <button className="btn-primary" disabled={busy === p.id} onClick={() => save(p.id)}>{busy === p.id ? 'Saving…' : 'Save'}</button>
              <button className="btn-secondary" disabled={!p.hasKey && !keys[p.id] || busy === 't' + p.id} onClick={async () => { if (keys[p.id]) await save(p.id); runTest(p.id); }}>{busy === 't' + p.id ? <Spinner size="sm" /> : null}Test connection</button>
              {p.keySource === 'saved' && <button className="btn-danger" onClick={() => save(p.id, { clearKey: true })}>Remove key</button>}
            </div>
          </div>
        </Card>))}
      <p className="text-[13.5px] text-[#6a7384] max-w-2xl">Report text is sent to the selected provider only when someone clicks “Review with AI” or “Improve wording”. Signatures and photos are never sent.</p>
    </div>
  );
}

export function SettingsPage() {
  const { user } = useAuthStore();
  const [params, setParams] = useSearchParams();
  const admin = user?.role === 'admin';
  const tabs = [{ id: 'profile', label: 'Profile' }, { id: 'security', label: 'Password' }, ...(admin ? [{ id: 'company', label: 'Company' }, { id: 'access', label: 'Access and email' }, { id: 'ai', label: 'AI' }] : [])];
  const tab = (tabs.find(t => t.id === params.get('tab'))?.id || 'profile') as string;
  return (
    <div className="animate-fade-in">
      <SectionHeader title="Settings" />
      <Tabs tabs={tabs} value={tab} onChange={t => setParams({ tab: t })} />
      <div className="mt-6">
        {tab === 'profile' && (
          <div className="space-y-6">
            <Profile />
            {user?.role !== 'viewer' && <SavedSignature />}
          </div>
        )}
        {tab === 'security' && <Security />}
        {tab === 'company' && admin && <Company />}
        {tab === 'access' && admin && <Access />}
        {tab === 'ai' && admin && <AI />}
      </div>
    </div>
  );
}