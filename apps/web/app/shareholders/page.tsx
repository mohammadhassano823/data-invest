import Link from 'next/link';
import PageHero from '@/components/PageHero';
import SiteFooter from '@/components/SiteFooter';
import { Icon } from '@/components/Icons';

export const metadata = { title: 'Shareholders – DataInvest' };

const points = [
  ['users', 'Own a part of the business', 'Shareholders hold a share of the company instead of a fixed-date plan.'],
  ['chart', 'Share in the results', 'Payouts depend on the company\'s real recorded profit.'],
  ['shield', 'Clear paperwork', 'Every share purchase comes with its own saved terms and a record you can view.'],
] as const;

export default function Shareholders() {
  return (
    <>
      <PageHero title="Shareholders" subtitle="Become part of the company, not only a plan holder." crumb="Shareholders" />
      <section className="section">
        <div className="notice">
          <Icon name="bell" size={22} />
          <div>
            <b>Coming soon.</b> Share ownership will open after our legal paperwork is approved. Join the waiting list and we will tell you first.
          </div>
        </div>
        <div className="card-grid three">
          {points.map(([icon, title, text]) => (
            <div className="info-card" key={title}>
              <span className="ico"><Icon name={icon} size={30} stroke={1.5} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          ))}
        </div>
        <div className="center" style={{ marginTop: 32 }}>
          <Link href="/contact" className="btn btn-gold btn-lg">Join the waiting list</Link>
        </div>
      </section>
      <SiteFooter />
    </>
  );
}
