import React, { useEffect, useState } from 'react';
import { Copy, Mail, Plus, UserPlus } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { Modal, Input, Select, Textarea, SearchInput, Badge, PageLoader, SectionHeader, showToast, Tabs, Avatar, Notice, EmptyState } from '../components/ui';
import { CERT_LEVELS, formatDate, getStatusColor, roleLabel, CHIP } from '../utils/helpers';

const ROLE_HELP: Record<string, string> = {
  admin: 'Full access, including team, settings and AI.',
  supervisor: 'Creates jobs, manages clients, reviews and approves reports.',
  technician: 'Sees assigned jobs, writes reports, manages own equipment and tickets.',
  viewer: 'Read-only access to approved reports.',
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function copy(text: string) { navigator.clipboard?.writeText(text).then(() => showToast('Link copied')).catch(() => showToast('Copy failed — select the link and copy it', 'error')); }

export default function TeamPage() {
  const { user: me } = useAuthStore();
  const [tab, setTab] = useState<'members' | 'invites'>('members');
  const [users, setUsers] = useState<any[] | null>(null);
  const [invites, setInvites] = useState<{ invitations: any[]; mailConfigured: boolean } | null>(null);
  const [q, setQ] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  const [edit, setEdit] = useState<any | null>(null);
  const [results, setResults] = useState<any[] | null>(null);
  const [invForm, setInvForm] = useState({ emails: '', role: 'technician', certLevel: '', employmentType: 'employee', message: '' });
  const [busy, setBusy] = useState(false);

  const load = () => { api.getUsers().then(setUsers); api.getInvitations().then(setInvites); };
  useEffect(load, []);
  if (!users || !invites) return <PageLoader />;

  const pending = users.filter(u => u.status === 'pending');
  const rejected = users.filter(u => u.status === 'rejected');
  const members = users.filter(u => u.status === 'approved' && [u.name, u.email, u.companyName].some((v: string) => (v || '').toLowerCase().includes(q.toLowerCase())));
  const openInvites = invites.invitations.filter(i => i.status === 'pending').length;

  const sendInvites = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      const emails = invForm.emails.split(/[\s,;]+/).filter(Boolean);
      const r = await api.invite({ ...invForm, emails });
      setResults(r.results); load();
    } catch (err: any) { showToast(err.message, 'error'); }
    setBusy(false);
  };

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.updateUser(edit.id, edit); showToast('Changes saved'); setEdit(null); load(); } catch (err: any) { showToast(err.message, 'error'); }
  };

  return (
    <div className="animate-fade-in">
      <SectionHeader title="Users" description="Approve new registrations, invite people, assign roles, and deactivate or reactivate accounts."
        actions={<button className="btn-primary" onClick={() => { setResults(null); setShowInvite(true); }}><UserPlus size={18} />Invite people</button>} />

      {pending.length > 0 && (
        <div className="card mb-6 !p-0 overflow-hidden">
          <div className="px-5 py-4" style={{ borderBottom: '1px solid var(--border)' }}><h2 className="section-title">Access requests ({pending.length})</h2></div>
          <div className="divide-y divide-[#eef1f7]">{pending.map(u => (
            <div key={u.id} className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3"><Avatar name={u.name} /><div><div className="text-[15px] font-medium">{u.name}</div><div className="text-[13.5px] text-[#6a7384]">{u.email}{u.companyName ? ` · ${u.companyName}` : ''} · {u.employmentType === 'contractor' ? 'Contractor' : 'Employee'} · asked to be: {u.requestedRole === 'viewer' ? 'Client / viewer' : 'Technician'}</div></div></div>
              <div className="flex items-center gap-2">
                <select id={`role-${u.id}`} defaultValue={u.requestedRole === 'viewer' ? 'viewer' : 'technician'} className="input-field !w-auto" aria-label="Role">{['technician', 'supervisor', 'viewer', 'admin'].map(r => <option key={r} value={r}>{roleLabel(r)}</option>)}</select>
                <button className="btn-primary btn-sm" onClick={async () => { await api.approveUser(u.id, (document.getElementById(`role-${u.id}`) as HTMLSelectElement).value); showToast('Access approved'); load(); }}>Approve</button>
                <button className="btn-secondary btn-sm" onClick={async () => { await api.rejectUser(u.id); showToast('Registration rejected'); load(); }}>Reject</button>
              </div>
            </div>))}</div>
        </div>
      )}

      <Tabs<'members' | 'invites'> value={tab} onChange={setTab} tabs={[{ id: 'members', label: 'Members', count: users.length - pending.length - rejected.length }, { id: 'invites', label: 'Invitations', count: openInvites }]} />

      {tab === 'members' && (
        <div className="mt-5 space-y-4">
          <div className="w-full sm:w-80"><SearchInput value={q} onChange={setQ} placeholder="Search by name or email" /></div>
          <div className="table-wrap"><table className="data-table">
            <thead><tr><th>Name</th><th>Role</th><th className="hidden md:table-cell">Certification</th><th className="hidden md:table-cell">Active jobs</th><th className="hidden lg:table-cell">Last sign in</th><th></th></tr></thead>
            <tbody>{members.map(u => (
              <tr key={u.id} className={!u.isActive ? 'opacity-60' : ''}>
                <td><div className="flex items-center gap-3"><Avatar name={u.name} size={34} /><div><div className="font-medium">{u.name}{u.id === me?.id && <span className="text-[#6a7384] font-normal"> (you)</span>}</div><div className="text-[13px] text-[#6a7384]">{u.email}</div></div></div></td>
                <td><div>{roleLabel(u.role)}</div><div className="text-[13px] text-[#6a7384]">{u.employmentType === 'contractor' ? `Contractor${u.companyName ? ' · ' + u.companyName : ''}` : 'Employee'}</div></td>
                <td className="hidden md:table-cell text-[#3d4452]">{[u.certLevel, u.certNumber].filter(Boolean).join(' · ') || '—'}</td>
                <td className="hidden md:table-cell">{u.activeJobs}</td>
                <td className="hidden lg:table-cell text-[#3d4452]">{u.lastLoginAt ? formatDate(u.lastLoginAt) : 'Never'}</td>
                <td className="text-right whitespace-nowrap">{!u.isActive && <Badge className={CHIP.grey}>Inactive</Badge>} <button className="btn-ghost btn-sm" onClick={() => setEdit({ ...u })}>Manage</button></td>
              </tr>))}</tbody></table></div>
          {rejected.length > 0 && (
            <div className="card !p-0 overflow-hidden mt-6">
              <div className="px-5 py-3.5" style={{ borderBottom: '1px solid var(--border)' }}><h2 className="section-title">Rejected registrations ({rejected.length})</h2></div>
              <div className="divide-y divide-[#eef1f7]">{rejected.map(u => (
                <div key={u.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div><div className="text-[15px]">{u.name}</div><div className="text-[13.5px] text-[#6a7384]">{u.email}</div></div>
                  <button className="btn-secondary btn-sm" onClick={async () => { await api.approveUser(u.id, u.requestedRole === 'viewer' ? 'viewer' : 'technician'); showToast('Approved'); load(); }}>Approve after all</button>
                </div>))}</div>
            </div>)}
        </div>
      )}

      {tab === 'invites' && (
        <div className="mt-5">
          {!invites.mailConfigured && <div className="mb-4"><Notice tone="warn" title="Email is not set up yet">Invitation emails cannot be sent until SMTP is configured on the server. You can still copy each invitation link and send it yourself.</Notice></div>}
          {invites.invitations.length === 0 ? <div className="card"><EmptyState title="No invitations yet" description="Invite a technician or contractor by email. They create their own password." action={<button className="btn-primary" onClick={() => setShowInvite(true)}><Plus size={18} />Invite people</button>} /></div> : (
            <div className="table-wrap"><table className="data-table">
              <thead><tr><th>Email</th><th>Role</th><th className="hidden sm:table-cell">Sent</th><th>Status</th><th></th></tr></thead>
              <tbody>{invites.invitations.map(i => (
                <tr key={i.id}><td>{i.email}<div className="text-[13px] text-[#6a7384]">by {i.invitedByName}</div></td><td>{roleLabel(i.role)}</td><td className="hidden sm:table-cell text-[#3d4452]">{formatDate(i.createdAt)}</td>
                  <td><Badge className={getStatusColor(i.status)}>{cap(i.status)}</Badge></td>
                  <td className="text-right whitespace-nowrap">{i.status !== 'accepted' && <>
                    <button className="btn-ghost btn-sm" onClick={async () => { const r = await api.resendInvite(i.id); r.emailSent ? showToast('Invitation sent again') : copy(r.link); }}>{i.status === 'pending' ? 'Resend' : 'Renew'}</button>
                    {i.status === 'pending' && <button className="btn-ghost btn-sm !text-[#a7261b]" onClick={async () => { await api.revokeInvite(i.id); load(); }}>Cancel</button>}</>}</td></tr>))}</tbody></table></div>)}
        </div>
      )}

      <Modal isOpen={showInvite} onClose={() => setShowInvite(false)} title="Invite people" size="md">
        {results ? (
          <div className="p-6 space-y-4">
            {results.map(r => r.error ? <Notice key={r.email} tone="error"><b className="font-medium">{r.email}</b> — {r.error}</Notice> : (
              <div key={r.email} className="rounded-lg border border-[#e2e7f1] p-4">
                <div className="flex items-center gap-2 text-[15px] font-medium"><Mail size={16} />{r.email}</div>
                <p className="text-[13.5px] text-[#6a7384] mt-1">{r.emailSent ? 'Invitation email sent.' : 'Email is not configured. Send this link to the person:'}</p>
                <div className="mt-2 flex gap-2"><input readOnly value={r.link} className="input-field !text-[13px]" onFocus={e => e.target.select()} /><button className="btn-secondary btn-sm" onClick={() => copy(r.link)}><Copy size={15} />Copy</button></div>
              </div>))}
            <div className="flex justify-end"><button className="btn-primary" onClick={() => { setShowInvite(false); setTab('invites'); setInvForm({ ...invForm, emails: '' }); }}>Done</button></div>
          </div>
        ) : (
          <form onSubmit={sendInvites} className="p-6 space-y-5">
            <Textarea label="Email addresses" value={invForm.emails} onChange={e => setInvForm({ ...invForm, emails: e.target.value })} placeholder="name@company.com" hint="Add one or several, separated by commas or new lines." required />
            <div className="grid sm:grid-cols-2 gap-4">
              <Select label="Role" value={invForm.role} onChange={e => setInvForm({ ...invForm, role: e.target.value })}>{Object.keys(ROLE_HELP).map(r => <option key={r} value={r}>{roleLabel(r)}</option>)}</Select>
              <Select label="Type" value={invForm.employmentType} onChange={e => setInvForm({ ...invForm, employmentType: e.target.value })}><option value="employee">Employee</option><option value="contractor">Contractor</option></Select>
            </div>
            <p className="help -mt-2">{ROLE_HELP[invForm.role]}</p>
            <Select label="Certification level (optional)" value={invForm.certLevel} onChange={e => setInvForm({ ...invForm, certLevel: e.target.value })}><option value="">Not specified</option>{CERT_LEVELS.map(l => <option key={l}>{l}</option>)}</Select>
            <Textarea label="Personal message (optional)" value={invForm.message} onChange={e => setInvForm({ ...invForm, message: e.target.value })} className="[&_textarea]:min-h-[72px]" />
            <div className="flex justify-end gap-3"><button type="button" className="btn-secondary" onClick={() => setShowInvite(false)}>Cancel</button><button className="btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send invitations'}</button></div>
          </form>)}
      </Modal>

      <Modal isOpen={!!edit} onClose={() => setEdit(null)} title={edit?.name} size="md">
        {edit && <form onSubmit={saveUser} className="p-6 space-y-4">
          <Input label="Full name" value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} required />
          <div className="grid sm:grid-cols-2 gap-4">
            <Select label="Role" value={edit.role} onChange={e => setEdit({ ...edit, role: e.target.value })} disabled={edit.id === me?.id}>{Object.keys(ROLE_HELP).map(r => <option key={r} value={r}>{roleLabel(r)}</option>)}</Select>
            <Select label="Type" value={edit.employmentType || 'employee'} onChange={e => setEdit({ ...edit, employmentType: e.target.value })}><option value="employee">Employee</option><option value="contractor">Contractor</option></Select>
            <Select label="Certification level" value={edit.certLevel || ''} onChange={e => setEdit({ ...edit, certLevel: e.target.value })}><option value="">None</option>{CERT_LEVELS.map(l => <option key={l}>{l}</option>)}</Select>
            <Input label="Certification number" value={edit.certNumber || ''} onChange={e => setEdit({ ...edit, certNumber: e.target.value })} />
            <Input label="Phone" value={edit.phone || ''} onChange={e => setEdit({ ...edit, phone: e.target.value })} />
            <Input label="Company (contractors)" value={edit.companyName || ''} onChange={e => setEdit({ ...edit, companyName: e.target.value })} />
          </div>
          <p className="help">{ROLE_HELP[edit.role]}</p>
          <label className="flex items-center gap-3 text-[15px]"><input type="checkbox" className="w-[18px] h-[18px] accent-[#0071fe]" checked={edit.isActive} disabled={edit.id === me?.id} onChange={e => setEdit({ ...edit, isActive: e.target.checked })} />Account is active (untick to deactivate, tick to reactivate)</label>
          <div className="flex flex-wrap justify-between gap-3 pt-2">
            <button type="button" className="btn-secondary btn-sm" onClick={async () => { const r = await api.userResetLink(edit.id); r.emailSent ? showToast('Password reset email sent') : copy(r.link); }}>Send password reset</button>
            <div className="flex gap-3"><button type="button" className="btn-secondary" onClick={() => setEdit(null)}>Cancel</button><button className="btn-primary">Save</button></div>
          </div>
        </form>}
      </Modal>
    </div>
  );
}
