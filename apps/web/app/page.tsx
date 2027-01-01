import Link from 'next/link';
import { Icon } from '@/components/Icons';
import Logo from '@/components/Logo';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import ExamplePlans from '@/components/ExamplePlans';
import CmsSections from '@/components/site/CmsSections';

const stats = [
  { icon: 'shield', value: 'Locked terms', label: 'Your accepted terms never change' },
  { icon: 'chart', value: 'Projected', label: 'Future figures are always labelled' },
  { icon: 'coin', value: 'Real profit', label: 'Returns are paid only from recorded profit' },
  { icon: 'check', value: 'Full history', label: 'Every step is saved and can be checked' },
];

const features = [
  ['shield', 'Bank-Level\nSecurity'], ['bolt', 'Real-Time\nTracking'], ['phone', 'Mobile Apps\n(Android & iOS)'],
  ['chart', 'Powerful\nReports'], ['headset', 'Real\nSupport'],
] as const;

export default function Home() {
  return (
    <>
      <section className="site-hero">
        <div className="hero-photo" />
        <SiteHeader />
        <div className="hero-body">
          <div className="eyebrow">Invest • Grow • Earn</div>
          <h1>Your Trusted Investment Platform</h1>
          <p>Clear plans, clear dates and clear records. Returns are projected, not guaranteed, and you can lose money.</p>
          <div className="hero-actions">
            <Link href="/register" className="btn btn-gold btn-lg">Start Investing <Icon name="arrow" size={16} /></Link>
            <Link href="/how-it-works" className="btn btn-ghost btn-lg">How it works</Link>
          </div>
        </div>
        <div className="stats-row">
          {stats.map((s) => (
            <div className="stat" key={s.label}>
              <span className="ico"><Icon name={s.icon} size={34} stroke={1.5} /></span>
              <div><b>{s.value}</b><span>{s.label}</span></div>
            </div>
          ))}
        </div>
        <svg className="wave" viewBox="0 0 1440 110" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 10 C 160 70, 330 85, 620 78 C 980 70, 1250 52, 1440 56 L1440 110 L0 110 Z" fill="#fff" />
          <path d="M0 10 C 160 70, 330 85, 620 78 L620 83 C 330 91, 150 84, 0 36 Z" fill="#FFC34D" />
        </svg>
      </section>

      <section className="plans" id="plans">
        <div className="plans-inner">
          <h2>Our Investment Plans</h2>
          <p className="sub">These are examples to help you learn. Our real plans change every day and are shown inside your own dashboard.</p>
          <ExamplePlans limit={3} />
        </div>
      </section>

      <CmsSections slug="home" />
      <section className="features-bar">
        <div className="features-inner">
          {features.map(([icon, text]) => (
            <div className="feature" key={text}>
              <span className="ico"><Icon name={icon} size={38} stroke={1.5} /></span>
              <span style={{ whiteSpace: 'pre-line' }}>{text}</span>
            </div>
          ))}
          <div className="brand-end">
            <Logo size={40} />
            <div className="tag">Invest Today... Prosper Tomorrow</div>
          </div>
        </div>
      </section>
      <SiteFooter />
    </>
  );
}
