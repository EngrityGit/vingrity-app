import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Briefcase, FileText, Users, Building2, Settings, LogOut, Menu, X,
  Wrench, BadgeCheck, Clock, Bell, ChevronDown, BookOpen, Plus, CloudOff, RefreshCw, Home,
} from 'lucide-react';
import { useAuthStore } from '../store/auth';
import { api } from '../lib/api';
import { Avatar, Notice } from './ui';
import { Logo } from './Logo';
import { useSyncStore } from '../store/sync';
import { syncAll, startSyncEngine } from '../lib/sync';
import { startShiftEngine } from '../lib/shift';
import { ClockChip } from './Clock';
import { cn, roleLabel, timeAgo } from '../utils/helpers';

type Item = { label: string; icon: React.ElementType; to: string; roles?: string[] };
const GROUPS: { title: string; items: Item[] }[] = [
  { title: 'Work', items: [
    { label: 'Dashboard', icon: LayoutDashboard, to: '/' },
    { label: 'Jobs', icon: Briefcase, to: '/jobs', roles: ['admin', 'supervisor', 'technician'] },
    { label: 'Reports', icon: FileText, to: '/reports' },
    { label: 'Timesheets', icon: Clock, to: '/timesheets', roles: ['admin', 'supervisor', 'technician'] },
  ]},
  { title: 'Directory', items: [
    { label: 'Clients', icon: Building2, to: '/clients', roles: ['admin', 'supervisor'] },
    { label: 'Users', icon: Users, to: '/team', roles: ['admin'] },
    { label: 'Library', icon: BookOpen, to: '/library', roles: ['admin', 'supervisor'] },
  ]},
  { title: 'Compliance', items: [
    { label: 'Equipment', icon: Wrench, to: '/equipment', roles: ['admin', 'supervisor', 'technician'] },
    { label: 'Safety tickets', icon: BadgeCheck, to: '/certifications', roles: ['admin', 'supervisor', 'technician'] },
  ]},
];

function Brand({ name }: { name: string }) {
  return <Link to="/" className="flex items-center min-w-0" aria-label={name}><Logo height={30} name={name} /></Link>;
}

function SyncStatus() {
  const { online, syncing, waiting, failed } = useSyncStore();
  const nav = useNavigate();
  if (online && !syncing && waiting === 0 && failed === 0) return null;
  const base = 'inline-flex items-center gap-1.5 px-3 min-h-[34px] rounded-full text-[13px] font-medium border';
  if (!online) return <span className={`${base} bg-[#fff4e0] text-[#85540a] border-[#f7e0b4]`} role="status"><CloudOff size={14} />Offline{waiting ? ` · ${waiting} waiting` : ''}</span>;
  if (failed > 0) return <button onClick={() => nav('/reports')} className={`${base} bg-[#fdeceb] text-[#a7261b] border-[#f6cfcb]`}>{failed} need{failed === 1 ? 's' : ''} attention</button>;
  return <button onClick={() => syncAll()} className={`${base} bg-[#cee7ff] text-[#004fb4] border-[#b5d9ff]`} role="status"><RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />{syncing ? 'Syncing…' : `${waiting} waiting to sync`}</button>;
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ items: any[]; unread: number }>({ items: [], unread: 0 });
  const nav = useNavigate();
  const ref = useRef<HTMLDivElement>(null);

  const load = () => api.getNotifications().then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, []);

  const go = async (n: any) => {
    if (!n.isRead) { await api.readNotification(n.id).catch(() => {}); load(); }
    setOpen(false);
    if (n.link) nav(n.link);
  };

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => { setOpen(o => !o); if (!open) load(); }} className="relative p-2.5 rounded-lg hover:bg-[#ecf0f8] text-[#3d4452]" aria-label={`Notifications${data.unread ? `, ${data.unread} unread` : ''}`}>
        <Bell size={20} />
        {data.unread > 0 && <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#0071fe] text-white text-[11px] font-medium flex items-center justify-center">{data.unread > 9 ? '9+' : data.unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-[min(380px,calc(100vw-2rem))] bg-white rounded-xl shadow-xl z-40 animate-scale-in overflow-hidden" style={{ border: '1px solid var(--border)' }}>
          <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: '1px solid var(--border)' }}>
            <span className="font-semibold text-[15px]">Notifications</span>
            {data.unread > 0 && <button className="text-[13.5px] text-[#0071fe] font-medium" onClick={async () => { await api.readAllNotifications(); load(); }}>Mark all as read</button>}
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            {data.items.length === 0 && <p className="px-4 py-10 text-center text-[14.5px] text-[#6a7384]">You are all caught up.</p>}
            {data.items.map(n => (
              <button key={n.id} onClick={() => go(n)} className={cn('w-full text-left px-4 py-3 hover:bg-[#f8faff] flex gap-3', !n.isRead && 'bg-[#f2f8ff]')} style={{ borderBottom: '1px solid #eef1f7' }}>
                <span className={cn('mt-2 w-2 h-2 rounded-full flex-shrink-0', n.isRead ? 'bg-transparent' : 'bg-[#0071fe]')} />
                <span className="min-w-0">
                  <span className="block text-[14.5px] font-medium">{n.title}</span>
                  {n.body && <span className="block text-[13.5px] text-[#3d4452] mt-0.5">{n.body}</span>}
                  <span className="block text-[12.5px] text-[#6a7384] mt-1">{timeAgo(n.createdAt)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [company, setCompany] = useState('Vingrity');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => { startSyncEngine(); startShiftEngine(); }, []);
  useEffect(() => { api.publicCompany().then(c => c?.name && setCompany(c.name)).catch(() => {}); }, []);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [location.pathname]);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, []);

  const isActive = (to: string) => to === '/' ? location.pathname === '/' : location.pathname.startsWith(to);
  const groups = GROUPS.map(g => ({ ...g, items: g.items.filter(i => !i.roles || i.roles.includes(user?.role || '')) })).filter(g => g.items.length);

  const canCreate = user?.role !== 'viewer';
  const Nav = () => (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="Main">
      {canCreate && <Link to="/reports/new" className="btn-primary w-full !min-h-[46px]"><Plus size={18} />New inspection</Link>}
      {groups.map(g => (
        <div key={g.title}>
          <p className="px-3 mb-1.5 text-[12px] font-medium text-[#6a7384]">{g.title}</p>
          <div className="space-y-0.5">
            {g.items.map(i => (
              <Link key={i.to} to={i.to} className={cn('nav-link', isActive(i.to) && 'active')} aria-current={isActive(i.to) ? 'page' : undefined}>
                <i.icon size={19} strokeWidth={1.75} /><span>{i.label}</span>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );

  const bottom = (
    <div className="p-3" style={{ borderTop: '1px solid var(--nav-border)' }}>
      <Link to="/settings" className={cn('nav-link', isActive('/settings') && 'active')}><Settings size={19} strokeWidth={1.75} /><span>Settings</span></Link>
    </div>
  );

  return (
    <div className="app-shell flex h-screen overflow-hidden" style={{ background: 'var(--bg)' }}>
      <aside className="no-print hidden lg:flex flex-col w-[256px] flex-shrink-0 bg-white" style={{ borderRight: '1px solid var(--nav-border)' }}>
        <div className="px-5 h-[68px] flex items-center flex-shrink-0" style={{ borderBottom: '1px solid var(--nav-border)' }}><Brand name={company} /></div>
        <Nav />{bottom}
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-[#1b1b1b]/50" onClick={() => setOpen(false)} />
          <aside className="absolute left-0 top-0 bottom-0 w-[280px] flex flex-col bg-white shadow-xl">
            <div className="px-5 h-[68px] flex items-center justify-between" style={{ borderBottom: '1px solid var(--nav-border)' }}>
              <Brand name={company} />
              <button onClick={() => setOpen(false)} className="p-2 -mr-2 text-[#6a7384]" aria-label="Close menu"><X size={20} /></button>
            </div>
            <Nav />{bottom}
          </aside>
        </div>
      )}

      <div className="app-col flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="flex-shrink-0 h-[68px] flex items-center justify-between px-4 lg:px-8 bg-white no-print" style={{ borderBottom: '1px solid var(--border)' }}>
          <button onClick={() => setOpen(true)} className="lg:hidden p-2 -ml-2 rounded-lg text-[#3d4452]" aria-label="Open menu"><Menu size={22} /></button>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-1">
            <ClockChip /><SyncStatus />
            <Notifications />
            <div className="relative" ref={menuRef}>
              <button onClick={() => setMenu(v => !v)} className="flex items-center gap-2.5 pl-2 pr-2 py-1.5 rounded-lg hover:bg-[#ecf0f8]" aria-haspopup="menu" aria-expanded={menu}>
                <Avatar name={user?.name} size={34} />
                <span className="hidden sm:block text-left leading-tight">
                  <span className="block text-[14.5px] font-medium">{user?.name}</span>
                  <span className="block text-[12.5px] text-[#6a7384]">{roleLabel(user?.role)}</span>
                </span>
                <ChevronDown size={16} className="text-[#6a7384] hidden sm:block" />
              </button>
              {menu && (
                <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-xl py-1.5 z-40 animate-scale-in" style={{ border: '1px solid var(--border)' }} role="menu">
                  <Link to="/settings" onClick={() => setMenu(false)} className="flex items-center gap-3 px-4 py-2.5 text-[14.5px] hover:bg-[#f4f6fb]" role="menuitem"><Settings size={17} /> Account settings</Link>
                  <button onClick={() => { logout(); navigate('/login'); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-[14.5px] hover:bg-[#f4f6fb] text-left" role="menuitem"><LogOut size={17} /> Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="app-main flex-1 overflow-y-auto pb-[calc(76px+env(safe-area-inset-bottom))] lg:pb-0">
          <div className="px-4 py-6 lg:px-8 lg:py-8 max-w-[1280px] mx-auto">
            {!!user?.mustChangePassword && (
              <div className="mb-6">
                <Notice tone="warn" title="Please set your own password">
                  You are using a temporary password. <Link to="/settings?tab=security" className="underline font-medium">Change it now</Link>.
                </Notice>
              </div>
            )}
            {children}
          </div>
        </main>
      </div>

      {/* phone navigation */}
      <nav className="lg:hidden no-print fixed bottom-0 inset-x-0 z-30 bg-white grid items-center" style={{ borderTop: '1px solid var(--border)', paddingBottom: 'env(safe-area-inset-bottom)', gridTemplateColumns: canCreate ? 'repeat(5, 1fr)' : 'repeat(3, 1fr)' }} aria-label="Quick navigation">
        {[{ to: '/', label: 'Home', icon: Home }, ...(canCreate ? [{ to: '/jobs', label: 'Jobs', icon: Briefcase }] : [])].map(i => (
          <Link key={i.to} to={i.to} className={cn('flex flex-col items-center gap-0.5 py-2.5 text-[11.5px]', isActive(i.to) ? 'text-[#0071fe] font-medium' : 'text-[#6a7384]')}><i.icon size={21} strokeWidth={1.75} />{i.label}</Link>))}
        {canCreate && <Link to="/reports/new" className="flex justify-center" aria-label="New inspection"><span className="w-12 h-12 -mt-5 rounded-full bg-[#0071fe] text-white flex items-center justify-center shadow-lg"><Plus size={24} /></span></Link>}
        <Link to="/reports" className={cn('flex flex-col items-center gap-0.5 py-2.5 text-[11.5px]', isActive('/reports') ? 'text-[#0071fe] font-medium' : 'text-[#6a7384]')}><FileText size={21} strokeWidth={1.75} />Reports</Link>
        <button onClick={() => setOpen(true)} className="flex flex-col items-center gap-0.5 py-2.5 text-[11.5px] text-[#6a7384]"><Menu size={21} strokeWidth={1.75} />More</button>
      </nav>
    </div>
  );
}
