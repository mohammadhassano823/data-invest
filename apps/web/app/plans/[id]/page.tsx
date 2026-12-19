'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import PageHero from '@/components/PageHero';
import SiteFooter from '@/components/SiteFooter';
import BusinessInfo from '@/components/site/BusinessInfo';
import { METHOD, PAYOUT, type PlanCard } from '@/components/PlanCards';
import { hasSession, niceDate, post, rm } from '@/lib/api';

type Detail = PlanCard & { planTerms: string; riskDisclosure: string; startRule: string; principalRule: string; perInvestorLimit: string };
type Preview = { amount: string; totalProfit: string; totalReturn: string; startDate: string; maturityDate: string; totalDays: number; startsOn: string; schedule: { number: number; dueDate: string; profit: string; principal: string }[] };

export default function PublicPlan() {
  const { id } = useParams<{ id: string }>();
  const [p, setP] = useState<Detail | null>(null);
  const [missing, setMissing] = useState(false);
  const [amount, setAmount] = useState('');
  const [pv, setPv] = useState<Preview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { fetch(`/api/plans/${id}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((d: Detail) => { setP(d); setAmount(d.minAmount); }).catch(() => setMissing(true)); }, [id]);
  async function calc() { setErr(null); try { setPv(await post<Preview>(`/plans/${id}/preview`, { amount })); } catch (e) { setPv(null); setErr(e instanceof Error ? e.message : 'Could not calculate.'); } }
  const go = hasSession() ? `/investor/plans/${id}` : '/login';
  return (
    <>
      <PageHero title={p?.name ?? 'Plan details'} subtitle="Everything you need to know before you invest." crumb="Investment Plans" />
      <section className="section narrow">
        {missing ? <div className="notice"><b>This plan is not open.</b> <Link href="/plans">See the open plans</Link></div> : null}
        {!p && !missing ? <p>Loading…</p> : null}
        {p ? (
          <>
            {p.description ? <p className="lead">{p.description}</p> : null}
            <div className="example">
              <div><span>Amount</span><b>{p.amountFixed ? rm(p.minAmount) : `${rm(p.minAmount)} – ${rm(p.maxAmount)}`}</b></div>
              <div><span>Duration</span><b>{p.durationValue} {p.durationUnit.toLowerCase()}</b></div>
              <div><span>Profit method</span><b>{METHOD[p.profitMethod]}{p.roiPercent ? ` (${p.roiPercent}%)` : ''}</b></div>
              <div><span>Payout</span><b>{PAYOUT[p.payoutTiming]}</b></div>
              <div><span>Principal</span><b>{p.principalRule === 'WITH_LAST_PROFIT' ? 'Paid with the last profit' : 'Paid separately'}</b></div>
              <div><span>Limit per investor</span><b>{rm(p.perInvestorLimit)}</b></div>
            </div>
            <h2 className="h3" style={{ marginTop: 28 }}>Try an amount</h2>
            <div className="toolbar">
              <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" aria-label="Amount in RM" />
              <button className="btn btn-gold" onClick={calc}>Calculate</button>
            </div>
            {err ? <div className="form-error" role="alert">{err}</div> : null}
            {pv ? (
              <div className="panel">
                <p><b>Projected</b> profit: {rm(pv.totalProfit)} · projected total: {rm(pv.totalReturn)}</p>
                <p>Estimated start: {niceDate(pv.startDate)} ({pv.startsOn}) · maturity: {niceDate(pv.maturityDate)} ({pv.totalDays} days)</p>
                <div className="dtable-wrap"><table className="dtable"><thead><tr><th>#</th><th>Due</th><th>Projected profit</th><th>Principal</th></tr></thead><tbody>
                  {pv.schedule.map((s) => <tr key={s.number}><td>{s.number}</td><td>{niceDate(s.dueDate)}</td><td>{rm(s.profit)}</td><td>{rm(s.principal)}</td></tr>)}
                </tbody></table></div>
              </div>
            ) : null}
            <h2 className="h3" style={{ marginTop: 28 }}>Plan terms</h2>
            <p style={{ whiteSpace: 'pre-line' }}>{p.planTerms}</p>
            <h2 className="h3">Risk disclosure</h2>
            <p style={{ whiteSpace: 'pre-line' }}>{p.riskDisclosure}</p>
            <div className="notice"><b>Not guaranteed.</b> Every future figure is projected. Returns are paid only from real profit recorded with proof, and you can lose money.</div>
            <div className="center" style={{ marginTop: 20 }}><Link href={go} className="btn btn-gold btn-lg">Invest now</Link></div>
          </>
        ) : null}
      </section>
      <div className="container" style={{ maxWidth: 900, margin: '0 auto', padding: '0 16px 24px' }}><BusinessInfo /></div>
      <SiteFooter />
    </>
  );
}
