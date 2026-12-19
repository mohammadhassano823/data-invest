'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/Icons';
import { rm } from '@/lib/api';

export interface PlanCard {
  id: string; code: string; name: string; description: string | null; minAmount: string; maxAmount: string; amountFixed: boolean; durationValue: number; durationUnit: string;
  exampleProfit: string; exampleTotal: string; roiPercent: string | null; profitMethod: string; profitPeriod: string | null; payoutTiming: string; remainingCapacity: string | null; riskNotice: string; imageUrl: string | null;
}
export const PAYOUT: Record<string, string> = { DAILY: 'Paid daily', WEEKLY: 'Paid weekly', MONTHLY: 'Paid monthly', AT_MATURITY: 'Paid at maturity' };
export const METHOD: Record<string, string> = { FIXED_AMOUNT: 'Fixed profit', PERCENT_FULL_TERM: 'Percentage for the full term', PERCENT_PER_PERIOD: 'Percentage per period' };
export const days = (c: { durationValue: number; durationUnit: string }) => (c.durationUnit === 'MONTHS' ? c.durationValue * 30 : c.durationValue);

export function usePlans() {
  const [plans, setPlans] = useState<PlanCard[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => { fetch('/api/plans').then((r) => (r.ok ? r.json() : Promise.reject())).then(setPlans).catch(() => { setPlans([]); setError(true); }); }, []);
  return { plans, error };
}

export function Card({ p, href, cta }: { p: PlanCard; href: string; cta: string }) {
  return (
    <article className="plan-card">
      <div className="name">{p.name}</div>
      <div className="amount">{p.amountFixed ? rm(p.minAmount) : `${rm(p.minAmount)} – ${rm(p.maxAmount)}`}</div>
      <div className="meta">Example profit: <b>{rm(p.exampleProfit)}</b> <small>(projected)</small></div>
      <div className="meta" style={{ marginTop: 6 }}>Duration: {p.durationValue} {p.durationUnit.toLowerCase()} &nbsp;|&nbsp; {METHOD[p.profitMethod]}</div>
      <div className="meta" style={{ marginTop: 6 }}>{PAYOUT[p.payoutTiming] ?? p.payoutTiming}</div>
      {p.remainingCapacity != null ? <div className="meta" style={{ marginTop: 6 }}>Room left: {rm(p.remainingCapacity)}</div> : null}
      <div className="meta" style={{ marginTop: 8, fontSize: 12 }}>{p.riskNotice}</div>
      <Link href={href} className="btn btn-gold">{cta} <Icon name="arrow" size={15} /></Link>
    </article>
  );
}

/** Live plans from the server. Nothing is shown until the admin publishes a plan. */
export default function PlanCards({ limit, filters = false }: { limit?: number; filters?: boolean }) {
  const { plans, error } = usePlans();
  const [amount, setAmount] = useState(''); const [dur, setDur] = useState(''); const [payout, setPayout] = useState('');
  const shown = useMemo(() => (plans ?? []).filter((p) => {
    if (amount && !(Number(p.minAmount) <= Number(amount) && Number(amount) <= Number(p.maxAmount))) return false;
    if (dur === 'short' && days(p) > 30) return false; if (dur === 'mid' && (days(p) <= 30 || days(p) > 90)) return false; if (dur === 'long' && days(p) <= 90) return false;
    if (payout && p.payoutTiming !== payout) return false;
    return true;
  }).slice(0, limit ?? 100), [plans, amount, dur, payout, limit]);
  return (
    <>
      {filters ? (
        <div className="toolbar" style={{ justifyContent: 'center' }}>
          <input type="number" min="0" placeholder="Amount (RM)" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount" />
          <select value={dur} onChange={(e) => setDur(e.target.value)} aria-label="Duration"><option value="">Any duration</option><option value="short">Up to 30 days</option><option value="mid">31 to 90 days</option><option value="long">More than 90 days</option></select>
          <select value={payout} onChange={(e) => setPayout(e.target.value)} aria-label="Payout"><option value="">Any payout</option>{Object.entries(PAYOUT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          {amount || dur || payout ? <button className="btn" onClick={() => { setAmount(''); setDur(''); setPayout(''); }}>Clear filters</button> : null}
        </div>
      ) : null}
      {plans === null ? <p className="center">Loading plans…</p> : null}
      {plans !== null && shown.length === 0 ? <p className="center">{error ? 'We could not load the plans. Please try again.' : plans.length === 0 ? 'No plans are open right now. Please check again soon.' : 'No plan matches these filters.'}</p> : null}
      <div className="plan-grid">{shown.map((p) => <Card key={p.id} p={p} href={`/plans/${p.id}`} cta="View details" />)}</div>
    </>
  );
}
