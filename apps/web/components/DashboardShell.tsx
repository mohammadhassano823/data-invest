'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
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

  useEffect(() => {
    if (!ready) return;
    if (!me) router.replace('/login');
    else if (me.mustChangePassword) router.replace('/change-password');
    else if (me.role !== role) router.replace(homeFor(me.role));
  }, [ready, me, role, router]);

  if (!ready || !me || me.role !== role) return <div className="dash-loading">Loading…</div>;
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
            <span className="bell"><Icon name="bell" size={20} /><i /></span>
            <span className="who"><span className="avatar">{initialsOf(name)}</span>{name}<Icon name="down" size={14} /></span>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}
