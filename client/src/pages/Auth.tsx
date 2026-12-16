import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { Input, Notice, Spinner, Select } from '../components/ui';
import { Logo } from '../components/Logo';

function Shell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  const [company, setCompany] = useState('Vingrity NDT & Technical Inc.');
  useEffect(() => { api.publicCompany().then(c => c?.name && setCompany(c.name)).catch(() => {}); }, []);
  return (
    <div className="min-h-screen flex bg-white">
      <div className="hidden lg:flex w-[44%] max-w-[620px] bg-[#1b1b1b] text-white flex-col justify-between p-12">
        <Logo height={34} name={company} onDark />
        <div>
          <h2 className="text-[32px] leading-[1.2] font-semibold tracking-tight max-w-md">Inspection jobs, reports and compliance in one place.</h2>
          <p className="mt-5 text-[16px] text-white/65 max-w-md leading-relaxed">Assign work to your technicians, keep equipment calibration and safety tickets current, and issue clear, consistent reports to your clients.</p>
        </div>
        <p className="text-[13px] text-white/45">{company}</p>
      </div>
      <div className="flex-1 flex flex-col justify-center px-6 py-10 sm:px-12">
        <div className="w-full max-w-[420px] mx-auto">
          <div className="lg:hidden mb-10"><Logo height={32} name={company} /></div>
          <h1 className="text-[28px] font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-[16px] text-[#6a7384]">{subtitle}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-8 text-[15px] text-[#3d4452]">{footer}</div>}
        </div>
      </div>
    </div>
  );
}

const Submit = ({ busy, children }: { busy: boolean; children: React.ReactNode }) => (
  <button type="submit" disabled={busy} className="btn-primary w-full !min-h-[48px] text-[16px]">{busy ? <><Spinner size="sm" className="!border-white/40 !border-t-white" /> Please wait…</> : children}</button>
);

/* ───────────────────────── Sign in ───────────────────────── */
export function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { login, isLoading } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [signupMode, setSignupMode] = useState<string>('request_access');
  useEffect(() => { api.config().then(c => setSignupMode(c.signupMode)).catch(() => {}); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    try { await login(email, password); navigate('/'); } catch (err) { setError(err instanceof Error ? err.message : 'Sign in failed'); }
  };

  return (
    <Shell title="Sign in" subtitle="Welcome back. Enter your details to continue."
      footer={signupMode === 'request_access'
        ? <>New here? <Link to="/signup" className="text-[#0071fe] font-medium">Request access</Link></>
        : <>Access is by invitation. Please use the link in your invitation email.</>}>
      <form onSubmit={submit} className="space-y-5" noValidate>
        {params.get('expired') && <Notice tone="info">Your session ended. Please sign in again.</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        <Input label="Email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" required autoFocus />
        <div>
          <Input label="Password" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required />
          <div className="mt-2 text-right"><Link to="/forgot-password" className="text-[14.5px] text-[#0071fe]">Forgot your password?</Link></div>
        </div>
        <Submit busy={isLoading}>Sign in</Submit>
      </form>
    </Shell>
  );
}

/* ───────────────────────── Sign up / request access / accept invite ───────────────────────── */
export function SignupPage({ invite }: { invite?: boolean }) {
  const { token } = useParams();
  const navigate = useNavigate();
  const setSession = useAuthStore(s => s.setSession);
  const [info, setInfo] = useState<any>(null);
  const [loading, setLoading] = useState(!!invite);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [mode, setMode] = useState('request_access');
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '', confirm: '', employmentType: 'employee', companyName: '', requestedRole: 'technician' });
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF(v => ({ ...v, [k]: e.target.value }));

  useEffect(() => {
    if (invite && token) api.getInvite(token).then(setInfo).catch(e => setError(e.message)).finally(() => setLoading(false));
    else api.config().then(c => setMode(c.signupMode)).catch(() => {});
  }, [invite, token]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    if (f.password !== f.confirm) return setError('The two passwords do not match.');
    setBusy(true);
    try {
      const res = await api.signup({ name: f.name, email: invite ? undefined : f.email, phone: f.phone, password: f.password, inviteToken: invite ? token : undefined,
        companyName: f.companyName || undefined, employmentType: f.employmentType, requestedRole: f.requestedRole });
      if (res.token) { setSession(res.token, res.user); navigate('/'); }
      else setDone(res.message);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create the account'); }
    setBusy(false);
  };

  if (loading) return <Shell title="One moment"><div className="flex justify-center py-8"><Spinner size="lg" /></div></Shell>;
  if (invite && !info) return <Shell title="Invitation problem"><Notice tone="error">{error || 'This invitation is not valid.'}</Notice><p className="mt-6"><Link to="/login" className="text-[#0071fe] font-medium">Go to sign in</Link></p></Shell>;
  if (done) return <Shell title="Request sent"><Notice tone="success">{done}</Notice><p className="mt-6 text-[15px] text-[#3d4452]">You cannot sign in until an administrator approves your request.</p><p className="mt-6"><Link to="/login" className="text-[#0071fe] font-medium">Back to sign in</Link></p></Shell>;
  if (!invite && mode === 'invite_only') return <Shell title="Invitation required"><Notice tone="info">Sign-up is by invitation only. Please ask your administrator to send you an invite.</Notice><p className="mt-6"><Link to="/login" className="text-[#0071fe] font-medium">Back to sign in</Link></p></Shell>;

  return (
    <Shell title={invite ? 'Create your account' : 'Request access'}
      subtitle={invite ? `${info.invitedBy ? info.invitedBy + ' invited you' : 'You were invited'} to join ${info.company} as a ${info.role}.` : 'An administrator will review your request.'}
      footer={<>Already have an account? <Link to="/login" className="text-[#0071fe] font-medium">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-5" noValidate>
        {error && <Notice tone="error">{error}</Notice>}
        <Input label="Full name" value={f.name} onChange={set('name')} autoComplete="name" required autoFocus />
        <Input label="Email" type="email" value={invite ? info.email : f.email} onChange={set('email')} disabled={invite} autoComplete="email" required />
        <Input label="Phone (optional)" type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" />
        {!invite && (
          <Select label="I need access as" value={f.requestedRole} onChange={set('requestedRole')} hint="An administrator reviews every request and sets your final role.">
            <option value="technician">Technician, I write inspection reports</option>
            <option value="viewer">Client, I view approved reports</option>
          </Select>
        )}
        {!invite && f.requestedRole === 'technician' && (
          <div className="grid sm:grid-cols-2 gap-4">
            <Select label="I am a" value={f.employmentType} onChange={set('employmentType')}><option value="employee">Employee</option><option value="contractor">Contractor</option></Select>
            {f.employmentType === 'contractor' && <Input label="Company (optional)" value={f.companyName} onChange={set('companyName')} />}
          </div>
        )}
        <Input label="Password" type="password" value={f.password} onChange={set('password')} autoComplete="new-password" hint="At least 8 characters, with a letter and a number." required />
        <Input label="Confirm password" type="password" value={f.confirm} onChange={set('confirm')} autoComplete="new-password" required />
        <Submit busy={busy}>{invite ? 'Create account' : 'Send request'}</Submit>
      </form>
    </Shell>
  );
}

/* ───────────────────────── Forgot / reset ───────────────────────── */
export function ForgotPasswordPage() {
  const [email, setEmail] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { const r: any = await api.forgotPassword(email); setMsg(r.message); } catch (err) { setError(err instanceof Error ? err.message : 'Please try again'); }
    setBusy(false);
  };
  return (
    <Shell title="Reset your password" subtitle="Enter your email and we will send you a link." footer={<Link to="/login" className="text-[#0071fe] font-medium">Back to sign in</Link>}>
      {msg ? <Notice tone="success">{msg}</Notice> : (
        <form onSubmit={submit} className="space-y-5" noValidate>
          {error && <Notice tone="error">{error}</Notice>}
          <Input label="Email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required autoFocus />
          <Submit busy={busy}>Send reset link</Submit>
        </form>
      )}
    </Shell>
  );
}

export function ResetPasswordPage() {
  const { token } = useParams(); const navigate = useNavigate();
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [ok, setOk] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    if (pw !== pw2) return setError('The two passwords do not match.');
    setBusy(true);
    try { await api.resetPassword(token!, pw); setOk(true); setTimeout(() => navigate('/login'), 2500); } catch (err) { setError(err instanceof Error ? err.message : 'Could not reset the password'); }
    setBusy(false);
  };
  return (
    <Shell title="Choose a new password" footer={<Link to="/login" className="text-[#0071fe] font-medium">Back to sign in</Link>}>
      {ok ? <Notice tone="success">Your password was updated. Taking you to sign in…</Notice> : (
        <form onSubmit={submit} className="space-y-5" noValidate>
          {error && <Notice tone="error">{error}</Notice>}
          <Input label="New password" type="password" value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" hint="At least 8 characters, with a letter and a number." required autoFocus />
          <Input label="Confirm new password" type="password" value={pw2} onChange={e => setPw2(e.target.value)} autoComplete="new-password" required />
          <Submit busy={busy}>Update password</Submit>
        </form>
      )}
    </Shell>
  );
}
