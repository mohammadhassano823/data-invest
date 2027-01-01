import Link from 'next/link';
import PageHero from '@/components/PageHero';
import ExamplePlans from '@/components/ExamplePlans';
import SiteFooter from '@/components/SiteFooter';

export const metadata = { title: 'Investment Plans – DataNexaPro' };

export default function Plans() {
  return (
    <>
      <PageHero title="Investment Plans" subtitle="Learn how our plans work. The real plans are inside your dashboard." crumb="Investment Plans" />
      <section className="section">
        <ExamplePlans />
        <p className="note center">Returns shown are projections. They are paid only from real profit that has been recorded with proof. Investing involves risk, including loss of money.</p>
      </section>
      <section className="section alt">
        <div className="center"><Link href="/how-it-works" className="btn btn-gold btn-lg">See how it works</Link></div>
      </section>
      <SiteFooter />
    </>
  );
}
