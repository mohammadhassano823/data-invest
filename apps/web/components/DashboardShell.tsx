'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { get, niceDate, post } from '@/lib/api';
import { displayName, homeFor, initialsOf, useAuth, type Me } from '@/lib/auth';
import { Icon } from './Icons';
import Logo from './Logo';

export interface NavItem { icon: string; label: string; active?: boolean; href?: string; group?: string; badge?: string }
type LegalPending = { id: string; type: string; version: number; title: string };

export default function DashboardShell({
  title, role, nav, children,
}: { title: string; role: Me['role']; nav: NavItem[]; children: React.ReactNode }) {
  const { ready, me, logout } = useAuth();
  const [menu, setMenu] = useState(false);
  const router = useRouter();
  const path = usePathname();
  const [bell, setBell] = useState<{ unread: number; items: { id: string; title: string; message: string; link: string | null; read: boolean; createdAt: string }[] }>({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const [badges, setBadges] = useState<Record<string, number>>({});
  const [legal, setLegal] = useState<LegalPending[]>([]);
  const [legalOk, setLegalOk] = useState(false);
  const [legalErr, setLegalErr] = useState<string | null>(null);
  const loadBell = useCallback(async () => { try { setBell(await get('/notifications')); } catch { /* ignore */ } }, []);
  useEffect(() => { if (!me) return; void loadBell(); const t = setInterval(loadBell, 30_000); return () => clearInterval(t); }, [me, loadBell]);

  // An investor must send their identity first. Until then only the identity page, help and logout are open.
  const kyc = (me as { investor?: { kycStatus?: string } | null } | null)?.investor?.kycStatus;
  const mustVerify = me?.role === 'INVESTOR' && (kyc === 'NOT_SUBMITTED' || kyc === 'RESUBMISSION_REQUIRED' || kyc === 'REJECTED');
  useEffect(() => { if (mustVerify && !/^\/investor\/(kyc|notifications)/.test(path)) router.replace('/investor/kyc'); }, [mustVerify, path, router]);

  const staff = me?.role === 'SUPER_ADMIN' || me?.role === 'AUDITOR';
  useEffect(() => {
    if (!staff) return;
    const run = async () => { try { setBadges(await get('/admin/badges')); } catch { /* ignore */ } };
    void run(); const t = setInterval(run, 60_000); return () => clearInterval(t);
  }, [staff]);
  useEffect(() => {
    if (me?.role !== 'INVESTOR' && me?.role !== 'AGENT') return;
    void get<{ pending: LegalPending[] }>('/me/legal-status').then((r) => setLegal(r.pending)).catch(() => undefined);
  }, [me?.role]);
  async function acceptLegal() {
    setLegalErr(null);
    try { await post('/me/accept-legal', { documentIds: legal.map((l) => l.id) }); setLegal([]); } catch (e) { setLegalErr(e instanceof Error ? e.message : 'Could not save.'); }
  }

  useEffect(() => {
    if (!ready) return;
    if (!me) router.replace('/login');
    else if (me.mustChangePassword) router.replace('/change-password');
    else if (me.role !== role && !(me.role === 'AUDITOR' && role === 'SUPER_ADMIN')) router.replace(homeFor(me.role));
  }, [ready, me, role, router]);

  if (!ready || !me || (me.role !== role && !(me.role === 'AUDITOR' && role === 'SUPER_ADMIN'))) return <div className="dash-loading">Loading…</div>;
  const name = displayName(me);

  return (
    <div className="dash">
      <aside className="side">
        <Link href="/" className="logo-wrap" aria-label="Go to the home page" style={{ display: 'block' }}><Logo size={26} /></Link>
        {nav.map((n, idx) => {
          const heading = n.group && n.group !== nav[idx - 1]?.group ? <div key={`g-${n.group}`} className="nav-group">{n.group}</div> : null;
          const on = n.href ? (n.href === path || (n.href.length > role.length + 2 && path.startsWith(n.href + '/'))) : !!n.active;
          const count = n.badge ? badges[n.badge] : 0;
          return (
            <span key={n.label} style={{ display: 'contents' }}>
              {heading}
              <Link href={n.href ?? '#'} className={on ? 'on' : ''}>
                <Icon name={n.icon} size={17} />
                <span>{n.label}</span>
                {count > 0 ? <em className="nbadge" aria-label={`${count} waiting`}>{count}</em> : null}
              </Link>
            </span>
          );
        })}
        <div className="spacer" />
        <a href="#" onClick={async (e) => { e.preventDefault(); await logout(); router.replace('/login'); }}><Icon name="logout" size={17} /><span>Logout</span></a>
      </aside>
      <div className="main">
        <header className="topbar">
          <h1>{title}</h1>
          <div className="top-right">
            <a className="bell" href={role === 'SUPER_ADMIN' ? '/admin/support' : '/support'} aria-label="Messages" title="Messages" style={{ position: 'relative', color: 'inherit', marginRight: 6 }}>
              <Icon name="mail" size={20} />{bell.items.some((n) => !n.read && (n.link === '/support' || n.link === '/admin/support')) ? <i /> : null}
            </a>
            <span className="bell" style={{ position: 'relative', cursor: 'pointer' }} onClick={() => setOpen((o) => !o)} aria-label="Notifications">
              <Icon name="bell" size={20} />{bell.unread > 0 ? <i /> : null}
              {open ? (
                <div className="bell-menu" onClick={(e) => e.stopPropagation()}>
                  <div className="bell-head"><b>Notifications</b>{bell.unread > 0 ? <a href="#" onClick={async (e) => { e.preventDefault(); await post('/notifications/read-all'); await loadBell(); }}>Mark all read</a> : null}</div>
                  {bell.items.length === 0 ? <div className="bell-empty">Nothing yet.</div> : bell.items.map((n) => (
                    <a key={n.id} href={n.link ?? '#'} className={n.read ? 'bell-item' : 'bell-item unread'} onClick={async () => { await post(`/notifications/${n.id}/read`); await loadBell(); setOpen(false); }}>
                      <b>{n.title}</b><span>{n.message}</span><small>{niceDate(n.createdAt)}</small>
                    </a>
                  ))}
                </div>
              ) : null}
            </span>
            <span className="who" style={{ position: 'relative', cursor: 'pointer' }} tabIndex={0} role="button" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setMenu(false); }}>
              <span className="avatar">{initialsOf(name)}</span>{name}<Icon name="down" size={14} />
              {menu ? (
                <div className="user-menu" role="menu" onMouseDown={(e) => e.preventDefault()} onClick={(e) => e.stopPropagation()}>
                  <Link href="/" role="menuitem">Home page</Link>
                  <Link href={role === 'SUPER_ADMIN' ? '/admin/settings' : role === 'AGENT' ? '/agent/profile' : '/investor/profile'} role="menuitem">{role === 'SUPER_ADMIN' ? 'Settings' : role === 'AGENT' ? 'My profile' : 'My profile'}</Link>
                  <a href="#" role="menuitem" onClick={(e) => { e.preventDefault(); setMenu(false); void logout().finally(() => { window.location.assign('/login'); }); }}>Log out</a>
                </div>
              ) : null}
            </span>
          </div>
        </header>
        {children}
      </div>
      {legal.length > 0 ? (
        <div className="modal-back" role="dialog" aria-modal="true" aria-label="Updated documents">
          <div className="modal">
            <h3>Our documents were updated</h3>
            <p>Please read the new versions and accept them. You can still look at your records, but you cannot make a new request until you accept.</p>
            <ul>{legal.map((l) => <li key={l.id}><a href={`/${l.type === 'RISK_DISCLOSURE' ? 'risk-disclosure' : l.type.toLowerCase()}`} target="_blank" rel="noopener noreferrer">{l.title}</a> (version {l.version})</li>)}</ul>
            <label style={{ display: 'flex', gap: 8, margin: '12px 0' }}><input type="checkbox" checked={legalOk} onChange={(e) => setLegalOk(e.target.checked)} /> I have read and accept the updated documents.</label>
            {legalErr ? <div className="form-error" role="alert">{legalErr}</div> : null}
            <button className="btn btn-gold" disabled={!legalOk} onClick={acceptLegal}>Accept and continue</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
