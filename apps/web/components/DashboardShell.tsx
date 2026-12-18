import Link from 'next/link';
import { Icon } from './Icons';
import Logo from './Logo';

export interface NavItem { icon: string; label: string; active?: boolean; href?: string }

export default function DashboardShell({
  title, userName, initials, nav, children,
}: { title: string; userName: string; initials: string; nav: NavItem[]; children: React.ReactNode }) {
  const main = nav.filter((n) => n.label !== 'Logout');
  return (
    <div className="dash">
      <aside className="side">
        <div className="logo-wrap"><Logo size={26} /></div>
        {main.map((n) => (
          <Link key={n.label} href={n.href ?? '#'} className={n.active ? 'on' : ''}>
            <Icon name={n.icon} size={17} />
            <span>{n.label}</span>
          </Link>
        ))}
        <div className="spacer" />
        <Link href="/login"><Icon name="logout" size={17} /><span>Logout</span></Link>
      </aside>
      <div className="main">
        <header className="topbar">
          <h1>{title}</h1>
          <div className="top-right">
            <span className="bell"><Icon name="bell" size={20} /><i /></span>
            <span className="who"><span className="avatar">{initials}</span>{userName}<Icon name="down" size={14} /></span>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}
