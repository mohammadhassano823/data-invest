import Link from 'next/link';
import PageHero from '@/components/PageHero';
import PlanCards from '@/components/PlanCards';
import SiteFooter from '@/components/SiteFooter';

export const metadata = { title: 'Investment Plans – DataInvest' };

export default function Plans() {
  return (
    <>
      <PageHero title="Investment Plans" subtitle="Choose the best plan that suits your investment goals." crumb="Investment Plans" />
      <section className="section">
        <PlanCards />
        <p className="note center">Returns shown are projections. They are paid only from real profit that has been recorded with proof. Investing involves risk, including loss of money.</p>
      </section>

      <section className="section alt">
        <h2 className="h2 center">Example: Daily Profit Plan</h2>
        <div className="example">
          <div><span>You invest</span><b>RM 100</b></div>
          <div><span>Profit</span><b>RM 80</b></div>
          <div><span>Total you receive</span><b>RM 180</b></div>
          <div><span>Start date</span><b>15 Dec 2026</b></div>
          <div><span>Maturity date</span><b>12 Jan 2027</b></div>
          <div><span>Paid</span><b>At maturity</b></div>
        </div>
        <p className="note center">28 days from the start date. The date and amounts are fixed when you invest.</p>
        <div className="center" style={{ marginTop: 20 }}><Link href="/register" className="btn btn-gold btn-lg">Start Investing</Link></div>
      </section>
      <SiteFooter />
    </>
  );
}
