'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Err, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, post, rm } from '@/lib/api';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type D = {
  id: string; reference: string; status: string; planName: string; amount: string; projectedProfit: string; totalReturn: string; startDate: string; maturityDate: string; rejectionReason: string | null;
  returns: { number: number; dueDate: string; profit: string; principal: string; status: string; paidAt?: string | null }[];
  history: { fromStatus: string | null; toStatus: string; reason: string | null; createdAt: string }[]; acceptedTerms: Record<string, unknown>; acceptedAt: string;
};

export default function InvestmentDetails() {
  const { id } = useParams<{ id: string }>();
  const d = useLoad<D>(`/investor/investments/${id}`);
  const [err, setErr] = useState<string | null>(null);
  const x = d.data;
  const days = x?.maturityDate ? Math.max(0, Math.ceil((new Date(x.maturityDate).getTime() - Date.now()) / 86_400_000)) : 0;
  const total = x && x.startDate ? Math.max(1, Math.ceil((new Date(x.maturityDate).getTime() - new Date(x.startDate).getTime()) / 86_400_000)) : 1;
  const done = Math.min(100, Math.max(0, Math.round(((total - days) / total) * 100)));
  const paid = (x?.returns ?? []).filter((r) => r.status === 'PAID').reduce((s, r) => s + Number(r.profit), 0);
  const accrued = x ? (Number(x.projectedProfit) * (total - days)) / total : 0; // for display only, cannot be withdrawn
  async function cancel() {
    if (!confirm('Cancel this request? The money goes back to your wallet.')) return;
    try { await post(`/investor/investments/${id}/cancel`); await d.reload(); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not cancel.'); }
  }
  function terms() {
    const blob = new Blob([JSON.stringify(x?.acceptedTerms, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `terms-${x?.reference}.json`; a.click();
  }
  return (
    <DashboardShell title={x ? `Investment ${x.reference}` : 'Investment'} role="INVESTOR" nav={investorNav}>
      <Err>{d.error ?? err}</Err>{d.busy && !x ? <Spinner /> : null}
      {x ? (
        <>
          <div className="cards c4">
            <div className="kpi t-blue"><div><b>{rm(x.amount)}</b><span>Invested · <Pill text={x.status} /></span></div></div>
            <div className="kpi t-mint"><div><b>{rm(x.projectedProfit)}</b><span>Projected profit</span></div></div>
            <div className="kpi t-sand"><div><b>{rm(accrued)}</b><span>Accrued so far (projected, display only)</span></div></div>
            <div className="kpi t-sky"><div><b>{rm(paid)}</b><span>Paid profit</span></div></div>
          </div>
          {x.status === 'ACTIVE' ? <section className="panel"><b>{days} days left</b> until {niceDate(x.maturityDate)}<div style={{ background: '#e8edf7', borderRadius: 8, height: 10, marginTop: 8 }}><div style={{ width: `${done}%`, background: '#f59e0b', height: 10, borderRadius: 8 }} /></div></section> : null}
          <section className="panel" style={{ marginTop: 16 }}>
            <h2>Return schedule <small style={{ color: 'var(--muted)' }}>(projected)</small></h2>
            <div className="dtable-wrap"><table className="dtable"><thead><tr><th>#</th><th>Due date</th><th>Profit</th><th>Principal</th><th>Status</th></tr></thead><tbody>
              {x.returns.map((r) => <tr key={r.number}><td>{r.number}</td><td>{niceDate(r.dueDate)}</td><td>{rm(r.profit)}</td><td>{rm(r.principal)}</td><td><Pill text={r.status} /></td></tr>)}
            </tbody></table></div>
          </section>
          <div className="grid-2" style={{ marginTop: 16 }}>
            <section className="panel"><h2>Status history</h2>
              {x.history.map((h, i) => <div key={i} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}><Pill text={h.toStatus} /> <small style={{ color: 'var(--muted)' }}>{niceDate(h.createdAt)}</small>{h.reason ? <div style={{ fontSize: 13 }}>{h.reason}</div> : null}</div>)}
            </section>
            <section className="panel page-stack"><h2>Accepted terms</h2>
              <p style={{ color: 'var(--muted)' }}>You accepted these terms on {niceDate(x.acceptedAt)}. They are saved and cannot be changed.</p>
              <button className="btn" style={{ width: 'fit-content' }} onClick={terms}>Download accepted terms</button>
              {['UNDER_REVIEW', 'PENDING'].includes(x.status) ? <button className="btn" style={{ width: 'fit-content' }} onClick={cancel}>Cancel request</button> : null}
              <Link href="/support" className="btn" style={{ width: 'fit-content' }}>Get support</Link>
            </section>
          </div>
        </>
      ) : null}
    </DashboardShell>
  );
}
