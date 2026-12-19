'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { get, niceDate, post } from '@/lib/api';
import { displayName, homeFor, initialsOf, useAuth, type Me } from '@/lib/auth';
import { Icon } from './Icons';
import Logo from './Logo';

export interface NavItem { icon: string; label: string; active?: boolean; href?: string }

export default function DashboardShell({
  title, role, nav, children,
}: { title: string; role: Me['role']; nav: NavItem[]; children: React.ReactNode }) {
  const { ready, me, logout } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [bell, setBell] = useState<{ unread: number; items: { id: string; title: string; message: string; link: string | null; read: boolean; createdAt: string }[] }>({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const loadBell = useCallback(async () => { try { setBell(await get('/notifications')); } catch { /* ignore */ } }, []);
  useEffect(() => { if (!me) return; void loadBell(); const t = setInterval(loadBell, 30_000); return () => clearInterval(t); }, [me, loadBell]);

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
        <div className="logo-wrap"><Logo size={26} /></div>
        {nav.map((n) => {
          const on = n.href ? (n.href === path || (n.href.length > role.length + 2 && path.startsWith(n.href + '/'))) : !!n.active;
          return (
            <Link key={n.label} href={n.href ?? '#'} className={on ? 'on' : ''}>
              <Icon name={n.icon} size={17} />
              <span>{n.label}</span>
            </Link>
          );
        })}
        <div className="spacer" />
        <a href="#" onClick={async (e) => { e.preventDefault(); await logout(); router.replace('/login'); }}><Icon name="logout" size={17} /><span>Logout</span></a>
      </aside>
      <div className="main">
        <header className="topbar">
          <h1>{title}</h1>
          <div className="top-right">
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
            <span className="who"><span className="avatar">{initialsOf(name)}</span>{name}<Icon name="down" size={14} /></span>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}
