'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Err, KycBanner, Spinner } from '@/components/dash/ui';
import { post, niceDate, rm } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Plan = { versionId: string; name: string; description: string | null; minAmount: string; maxAmount: string; amountStep: string | null; planTerms: string; riskDisclosure: string; durationValue: number; durationUnit: string; amountFixed: boolean };
type Preview = { amount: string; totalProfit: string; totalReturn: string; startDate: string; maturityDate: string; totalDays: number; startsOn: string };

export default function PlanDetail() {
  const { id } = useParams<{ id: string }>();
  const { me } = useAuth();
  const router = useRouter();
  const plan = useLoad<Plan>(`/plans/${id}`);
  const wallet = useLoad<{ available: string }>('/investor/wallet');
  const [amount, setAmount] = useState('');
  const [pv, setPv] = useState<Preview | null>(null);
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const p = plan.data;

  async function preview(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null); setPv(null); setAgree(false);
    try { setPv(await post<Preview>(`/plans/${id}/preview`, { amount })); } catch (x) { setError(x instanceof Error ? x.message : 'Could not calculate.'); } finally { setBusy(false); }
  }
  async function confirm() {
    if (!p) return;
    setBusy(true); setError(null);
    try {
      await post('/investor/investments', { planId: id, planVersionId: p.versionId, amount, acceptTerms: true }, true);
      router.replace('/investor/investments?new=1');
    } catch (x) { setError(x instanceof Error ? x.message : 'Could not send the request.'); } finally { setBusy(false); }
  }

  return (
    <DashboardShell title={p?.name ?? 'Investment Plan'} role="INVESTOR" nav={investorNav}>
      <KycBanner status={me?.investor?.kycStatus} />
      {plan.busy && !p ? <Spinner /> : null}
      <Err>{plan.error}</Err>
      {p ? (
        <div className="grid-2">
          <section className="panel page-stack">
            <h2>Choose your amount</h2>
            {p.description ? <p style={{ color: 'var(--muted)' }}>{p.description}</p> : null}
            <form className="dform" onSubmit={preview}>
              <label>Amount in RM ({rm(p.minAmount)} – {rm(p.maxAmount)}{p.amountStep ? `, steps of ${rm(p.amountStep)}` : ''})
                <input inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); setPv(null); }} placeholder={p.minAmount} required />
              </label>
              <div style={{ color: 'var(--muted)', fontSize: 13 }}>Available in your wallet: <b>{rm(wallet.data?.available)}</b>. <Link href="/investor/deposit"><b>Add money</b></Link></div>
              <button className="btn btn-gold" disabled={busy || !amount} type="submit">{busy && !pv ? 'Please wait…' : 'Show my return'}</button>
            </form>
            <Err>{error}</Err>
          </section>
          <section className="panel page-stack">
            <h2>Your return</h2>
            {!pv ? <p style={{ color: 'var(--muted)' }}>Enter an amount to see your exact profit, total and date before you confirm.</p> : (
              <>
                <div className="kv">
                  <div><span>You invest</span><b>{rm(pv.amount)}</b></div>
                  <div><span>Profit</span><b>{rm(pv.totalProfit)}</b></div>
                  <div className="total"><span>Total you receive</span><b>{rm(pv.totalReturn)}</b></div>
                  <div><span>Starts</span><b>{niceDate(pv.startDate)}</b></div>
                  <div><span>Paid on</span><b>{niceDate(pv.maturityDate)}</b></div>
                  <div><span>Duration</span><b>{pv.totalDays} days</b></div>
                </div>
                <p style={{ color: 'var(--muted)', fontSize: 13 }}>{pv.startsOn}. These figures are saved when you confirm and never change. Returns are paid from recorded real profit and are not guaranteed.</p>
                <details><summary><b>Plan terms</b></summary><p style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{p.planTerms}</p></details>
                <details><summary><b>Risk disclosure</b></summary><p style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{p.riskDisclosure}</p></details>
                <label style={{ display: 'flex', gap: 10, fontSize: 14 }}><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I have read and accept the plan terms and the risk disclosure.</label>
                <button className="btn btn-gold btn-block" disabled={busy || !agree} onClick={confirm}>{busy ? 'Please wait…' : 'Confirm investment'}</button>
              </>
            )}
          </section>
        </div>
      ) : null}
    </DashboardShell>
  );
}
