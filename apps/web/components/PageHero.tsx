import BackButton from '@/components/BackButton';
import SiteHeader from '@/components/SiteHeader';

export default function PageHero({ title, subtitle, crumb }: { title: string; subtitle: string; crumb: string }) {
  return (
    <section className="page-hero">
      <SiteHeader />
      <div className="page-hero-body">
        <BackButton />
        <div className="crumb">Home / {crumb}</div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      <svg className="wave wave-sm" viewBox="0 0 1440 80" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 8 C 160 50, 330 62, 620 56 C 980 50, 1250 38, 1440 40 L1440 80 L0 80 Z" fill="#fff" />
        <path d="M0 8 C 160 50, 330 62, 620 56 L620 60 C 330 68, 150 62, 0 26 Z" fill="#FFC34D" />
      </svg>
    </section>
  );
}
