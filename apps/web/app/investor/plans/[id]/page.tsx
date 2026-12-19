'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import BusinessInfo from '@/components/site/BusinessInfo';
import { Err, KycBanner, Spinner } from '@/components/dash/ui';
import { post, niceDate, rm } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Plan = { versionId: string; name: string; description: string | null; minAmount: string; maxAmount: string; amountStep: string | null; planTerms: string; riskDisclosure: string; durationValue: number; durationUnit: string; amountFixed: boolean };
type Preview = { amount: string; totalProfit: string; totalReturn: string; startDate: string; maturityDate: string; totalDays: number; startsOn: string };

const STEPS = ['Amount', 'Terms', 'Payment', 'Review', 'Done'];
type Done = { reference: string; status: string };

export default function PlanDetail() {
  const { id } = useParams<{ id: string }>();
  const { me } = useAuth();
  const router = useRouter();
  const plan = useLoad<Plan>(`/plans/${id}`);
  const wallet = useLoad<{ available: string }>('/investor/wallet');
  const [step, setStep] = useState(1);
  const [amount, setAmount] = useState('');
  const [pv, setPv] = useState<Preview | null>(null);
  const [agree, setAgree] = useState(false);
  const [source, setSource] = useState<'WALLET' | 'BANK' | ''>('');
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const p = plan.data;
  const available = Number(wallet.data?.available ?? 0);
  const short = pv ? Math.max(0, Number(pv.amount) - available) : 0;

  async function preview(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null); setPv(null); setAgree(false);
    try { setPv(await post<Preview>(`/plans/${id}/preview`, { amount })); setStep(2); } catch (x) { setError(x instanceof Error ? x.message : 'Could not calculate.'); } finally { setBusy(false); }
  }
  async function confirm() {
    if (!p) return;
    setBusy(true); setError(null);
    try {
      const r = await post<Done>('/investor/investments', { planId: id, planVersionId: p.versionId, amount, acceptTerms: true }, true);
      setDone(r); setStep(5);
    } catch (x) { setError(x instanceof Error ? x.message : 'Could not send the request.'); } finally { setBusy(false); }
  }
  const back = () => { setError(null); setStep((s) => Math.max(1, s - 1)); };

  return (
    <DashboardShell title={p?.name ?? 'Investment Plan'} role="INVESTOR" nav={investorNav}>
      <KycBanner status={me?.investor?.kycStatus} />
      {plan.busy && !p ? <Spinner /> : null}
      <Err>{plan.error}</Err>
      {p ? (
        <section className="panel page-stack" style={{ maxWidth: 760 }}>
          <ol className="steps" aria-label="Steps">{STEPS.map((n, i) => <li key={n} className={step === i + 1 ? 'on' : step > i + 1 ? 'done' : ''}><span>{step > i + 1 ? '✓' : i + 1}</span>{n}</li>)}</ol>

          {step === 2 ? <BusinessInfo /> : null}
          {step === 1 ? (
            <form className="dform" onSubmit={preview}>
              <h2>Step 1. Choose your amount</h2>
              {p.description ? <p style={{ color: 'var(--muted)' }}>{p.description}</p> : null}
              <label>Amount in RM ({rm(p.minAmount)} – {rm(p.maxAmount)}{p.amountStep ? `, steps of ${rm(p.amountStep)}` : ''})
                <input inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); setPv(null); }} placeholder={p.minAmount} required />
              </label>
              <div style={{ color: 'var(--muted)', fontSize: 13 }}>Available in your wallet: <b>{rm(wallet.data?.available)}</b></div>
              <Err>{error}</Err>
              <button className="btn btn-gold" disabled={busy || !amount} type="submit">{busy ? 'Please wait…' : 'Next'}</button>
            </form>
          ) : null}

          {step === 2 && pv ? (
            <div className="page-stack">
              <h2>Step 2. Read and accept the terms</h2>
              <div className="kv">
                <div><span>You invest</span><b>{rm(pv.amount)}</b></div><div><span>Profit</span><b>{rm(pv.totalProfit)}</b></div>
                <div className="total"><span>Total you receive</span><b>{rm(pv.totalReturn)}</b></div><div><span>Starts</span><b>{niceDate(pv.startDate)}</b></div>
                <div><span>Paid on</span><b>{niceDate(pv.maturityDate)}</b></div><div><span>Duration</span><b>{pv.totalDays} days</b></div>
              </div>
              <p style={{ color: 'var(--muted)', fontSize: 13 }}>{pv.startsOn}. These figures are saved when you confirm and never change. Returns are paid from recorded real profit and are not guaranteed.</p>
              <details open><summary><b>Plan terms</b></summary><p style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{p.planTerms}</p></details>
              <details open><summary><b>Risk disclosure</b></summary><p style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{p.riskDisclosure}</p></details>
              <label style={{ display: 'flex', gap: 10, fontSize: 14 }}><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I have read and accept the plan terms and the risk disclosure.</label>
              <div className="toolbar"><button className="btn" onClick={back}>Back</button><button className="btn btn-gold" disabled={!agree} onClick={() => setStep(3)}>Next</button></div>
            </div>
          ) : null}

          {step === 3 && pv ? (
            <div className="page-stack">
              <h2>Step 3. How will you pay?</h2>
              <label className={`choice ${source === 'WALLET' ? 'on' : ''}`} style={{ opacity: short > 0 ? 0.55 : 1 }}>
                <input type="radio" name="src" disabled={short > 0} checked={source === 'WALLET'} onChange={() => setSource('WALLET')} />
                <span><b>Use my wallet</b><br /><small>Available {rm(wallet.data?.available)}{short > 0 ? ` — you need ${rm(short)} more` : ''}</small></span>
              </label>
              <label className={`choice ${source === 'BANK' ? 'on' : ''}`}>
                <input type="radio" name="src" checked={source === 'BANK'} onChange={() => setSource('BANK')} />
                <span><b>Add money by bank transfer first</b><br /><small>You transfer to our bank account and upload the receipt. We check it by hand, then the money is in your wallet and you come back here.</small></span>
              </label>
              <div className="toolbar"><button className="btn" onClick={back}>Back</button>
                {source === 'BANK' ? <Link className="btn btn-gold" href={`/investor/deposit?amount=${short > 0 ? short.toFixed(2) : pv.amount}`}>Go to Add money</Link> : <button className="btn btn-gold" disabled={source !== 'WALLET'} onClick={() => setStep(4)}>Next</button>}</div>
            </div>
          ) : null}

          {step === 4 && pv && p ? (
            <div className="page-stack">
              <h2>Step 4. Check and confirm</h2>
              <div className="kv">
                <div><span>Plan</span><b>{p.name}</b></div><div><span>You invest</span><b>{rm(pv.amount)}</b></div><div><span>Profit</span><b>{rm(pv.totalProfit)}</b></div>
                <div className="total"><span>Total you receive</span><b>{rm(pv.totalReturn)}</b></div><div><span>Starts</span><b>{niceDate(pv.startDate)}</b></div><div><span>Paid on</span><b>{niceDate(pv.maturityDate)}</b></div>
                <div><span>Paid from</span><b>My wallet (RM {rm(wallet.data?.available).replace('RM ', '')} available)</b></div><div><span>Terms</span><b>Accepted</b></div>
              </div>
              <p style={{ color: 'var(--muted)', fontSize: 13 }}>The amount is held in your wallet until we approve the request. If we do not approve it, it goes back to your wallet. Returns are not guaranteed.</p>
              <Err>{error}</Err>
              <div className="toolbar"><button className="btn" onClick={back}>Back</button><button className="btn btn-gold" disabled={busy} onClick={confirm}>{busy ? 'Please wait…' : 'Confirm investment'}</button></div>
            </div>
          ) : null}

          {step === 5 && done ? (
            <div className="page-stack">
              <h2>✓ Your request was sent</h2>
              <div className="kv"><div><span>Reference</span><b>{done.reference}</b></div><div><span>Status</span><b>{done.status.replace('_', ' ')}</b></div></div>
              <p>We will check it and tell you here and by notification. The money is held in your wallet until then.</p>
              <div className="toolbar"><button className="btn btn-gold" onClick={() => router.push('/investor/investments?new=1')}>See my investments</button><Link className="btn" href="/investor/plans">Back to plans</Link></div>
            </div>
          ) : null}
        </section>
      ) : null}
    </DashboardShell>
  );
}
