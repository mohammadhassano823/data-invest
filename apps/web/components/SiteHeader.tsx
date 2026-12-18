'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Logo from '@/components/Logo';
import { navLinks } from '@/lib/data';

export default function SiteHeader() {
  const path = usePathname();
  return (
    <header className="site-nav">
      <Link href="/" aria-label="DataInvest home"><Logo size={36} /></Link>
      <nav aria-label="Main">
        {navLinks.map(([href, label]) => (
          <Link key={href} href={href} className={path === href ? 'active' : ''}>{label}</Link>
        ))}
      </nav>
      <details className="burger">
        <summary aria-label="Menu"><span /><span /><span /></summary>
        <div>
          {navLinks.map(([href, label]) => (<Link key={href} href={href}>{label}</Link>))}
          <Link href="/mobile">Mobile App</Link>
          <Link href="/investor">Investor dashboard</Link>
          <Link href="/agent">Agent dashboard</Link>
          <Link href="/admin">Super Admin dashboard</Link>
          <Link href="/login">Login</Link>
          <Link href="/register">Sign Up</Link>
        </div>
      </details>
      <div className="nav-actions">
        <details className="dash-menu">
          <summary>Dashboards</summary>
          <div>
            <Link href="/investor">Investor</Link>
            <Link href="/agent">Agent</Link>
            <Link href="/admin">Super Admin</Link>
            <Link href="/mobile">Mobile App</Link>
          </div>
        </details>
        <Link href="/login" className="btn btn-ghost">Login</Link>
        <Link href="/register" className="btn btn-gold">Sign Up</Link>
      </div>
    </header>
  );
}
