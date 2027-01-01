import Link from 'next/link';
import PageHero from '@/components/PageHero';
import SiteFooter from '@/components/SiteFooter';
import { Icon } from '@/components/Icons';
import CmsSections from '@/components/site/CmsSections';
import CompanyFacts from '@/components/site/CompanyFacts';

export const metadata = { title: 'About Us – DataNexaPro' };

const values = [
  ['shield', 'Safety first', 'Your money and your information are protected by strict checks, locked records and a full history of important actions.'],
  ['check', 'Clear terms', 'Before you invest you see your amount, your profit, the total and the date. Those figures are saved and never change.'],
  ['chart', 'Proof, not promises', 'Returns are paid from real profit that we record with proof. Projections are always labelled as projections.'],
  ['headset', 'Real support', 'A real team answers your questions, every day.'],
] as const;

const steps = [
  ['1', 'Create your account', 'Sign up with your email and confirm it with a code.'],
  ['2', 'Verify your identity', 'A short, one-time check that keeps everyone safe.'],
  ['3', 'Choose a plan', 'Compare amount, profit and duration. Confirm when you are happy.'],
  ['4', 'Get paid at maturity', 'Your principal and profit are paid on the date shown.'],
] as const;

export default function About() {
  return (
    <>
      <PageHero title="About DataNexaPro" subtitle="A simple, transparent way to put your money to work." crumb="About" />
      <section className="section">
        <div className="two-col">
          <div>
            <h2 className="h2">Who we are</h2>
            <p className="lead">DataNexaPro is an investment platform built around a data-centre business. You choose a plan, we put the money to work, and you are paid on a date that is fixed on day one.</p>
            <p className="lead">We believe investing should never feel like guessing. That is why every plan shows the full picture up front, and why every number you see comes from our records, not from a sales page.</p>
            <Link href="/plans" className="btn btn-gold">See our plans <Icon name="arrow" size={15} /></Link>
          </div>
          <div className="panel-art" aria-hidden="true">
            <Icon name="chart" size={120} stroke={1} />
          </div>
        </div>
      </section>

      <CompanyFacts />
      <CmsSections slug="about" />
      <section className="section alt">
        <h2 className="h2 center">What we stand for</h2>
        <div className="card-grid four">
          {values.map(([icon, title, text]) => (
            <div className="info-card" key={title}>
              <span className="ico"><Icon name={icon} size={30} stroke={1.5} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <h2 className="h2 center">How it works</h2>
        <div className="how">
          {steps.map(([n, title, text]) => (
            <div className="how-step" key={n}>
              <span className="num">{n}</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </section>
      <SiteFooter />
    </>
  );
}
