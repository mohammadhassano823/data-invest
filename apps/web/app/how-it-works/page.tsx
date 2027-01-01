import Link from 'next/link';
import PageHero from '@/components/PageHero';
import SiteFooter from '@/components/SiteFooter';
import CmsSections from '@/components/site/CmsSections';

export const metadata = { title: 'How It Works – DataNexaPro' };

const steps = [
  ['Register', 'Create an account with your name, email and phone, and accept the terms, privacy policy and risk disclosure. Confirm your email with a code.'],
  ['Verify your identity (KYC)', 'Send your ID details, a photo of your ID and a selfie. We check them privately. This is needed before any money moves.'],
  ['Deposit', 'Pick a payment method, transfer to the bank account shown with your unique reference, then upload the receipt. We check the real bank account before adding the money to your wallet.'],
  ['Invest', 'Choose a plan, see the projected profit, dates and schedule, accept the terms, and confirm. A copy of the terms you accepted is saved and never changes.'],
  ['Maturity', 'On the maturity date shown in your investment, the return becomes due. Returns are paid only from real profit that we record with proof.'],
  ['Withdraw', 'Add a bank account in your own name, confirm it with a code, then ask for a withdrawal. We review it, send the transfer and show you the payment reference.'],
];

export default function How() {
  return (
    <>
      <PageHero title="How It Works" subtitle="Six clear steps from sign-up to withdrawal." crumb="How It Works" />
      <section className="section">
        <div className="how six">
          {steps.map(([t, d], i) => <div className="how-step" key={t}><span className="num">{i + 1}</span><h3>{t}</h3><p>{d}</p></div>)}
        </div>
        <p className="note center">Returns shown on this website are projections and are not guaranteed. Investing involves risk, including loss of money.</p>
        <div className="center" style={{ marginTop: 20 }}>
          <Link href="/register" className="btn btn-gold btn-lg">Register</Link>{' '}
          <Link href="/plans" className="btn btn-lg">View plans</Link>
        </div>
      </section>
      <CmsSections slug="how-it-works" />
      <SiteFooter />
    </>
  );
}
