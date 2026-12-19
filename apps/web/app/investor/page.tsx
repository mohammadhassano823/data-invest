'use client';
import Link from 'next/link';
import DashboardShell from '@/components/DashboardShell';
import { Icon } from '@/components/Icons';
import { Empty, Err, KycBanner, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, rm } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Wallet = { available: string; reserved: string; invested: string; total: string };
type Inv = { id: string; planName: string; status: string; amount: string; projectedProfit: string; maturityDate: string };
type Hist = { items: { date: string; description: string; direction: 'IN' | 'OUT'; amount: string }[] };

export default function Investor() {
  const { me } = useAuth();
  const w = useLoad<Wallet>('/investor/wallet');
  const inv = useLoad<Inv[]>('/investor/investments');
  const h = useLoad<Hist>('/investor/wallet/history');

  const active = (inv.data ?? []).filter((i) => i.status === 'ACTIVE');
  const next = [...active].sort((a, b) => a.maturityDate.localeCompare(b.maturityDate))[0];
  const daysLeft = next ? Math.max(0, Math.ceil((new Date(next.maturityDate).getTime() - Date.now()) / 86_400_000)) : 0;
  const profit = active.reduce((s, i) => s + Number(i.projectedProfit), 0);

  return (
    <DashboardShell title="Investor Dashboard" role="INVESTOR" nav={investorNav}>
      <KycBanner status={me?.investor?.kycStatus} />
      {w.busy && !w.data ? <Spinner /> : null}
      <Err>{w.error ?? inv.error}</Err>
      <div className="cards c4">
        <div className="kpi t-mint"><span className="ico"><Icon name="wallet" size={22} /></span><div><b>{rm(w.data?.available)}</b><span>Available Balance</span></div></div>
        <div className="kpi t-blue"><span className="ico"><Icon name="chart" size={22} /></span><div><b>{rm(w.data?.invested)}</b><span>Total Invested</span></div></div>
        <div className="kpi t-sand"><span className="ico"><Icon name="coin" size={22} /></span><div><b>{rm(profit)}</b><span>Expected Profit (active)</span></div></div>
        <div className="kpi t-sky"><span className="ico"><Icon name="plans" size={22} /></span><div><b>{active.length}</b><span>Active Investments</span></div></div>
      </div>
      <div className="grid-2">
        <section className="panel">
          <div className="panel-head"><h2>My Investments</h2><Link href="/investor/investments">View all</Link></div>
          {inv.data?.length === 0 ? <Empty>You have no investments yet. <Link href="/investor/plans"><b>See the plans</b></Link></Empty> : (
            <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Plan</th><th>Amount</th><th>Profit</th><th>Paid on</th><th>Status</th></tr></thead><tbody>
              {(inv.data ?? []).slice(0, 5).map((i) => (
                <tr key={i.id}><td>{i.planName}</td><td>{rm(i.amount)}</td><td>{rm(i.projectedProfit)}</td><td>{niceDate(i.maturityDate)}</td><td><Pill text={i.status} /></td></tr>
              ))}
            </tbody></table></div>
          )}
        </section>
        <section className="panel">
          <h2>Upcoming Return</h2>
          {next ? (
            <>
              <div className="return-box"><span className="ico"><Icon name="calendar" size={22} /></span><div><b>{niceDate(next.maturityDate)}</b><span>{next.planName}</span></div></div>
              <div className="countdown"><b>{daysLeft} Days</b><span>Left</span></div>
            </>
          ) : <Empty>No active investment yet.</Empty>}
          <div className="tx-head"><span>Recent Transactions</span><Link href="/investor/transactions">View All &gt;</Link></div>
          {h.data?.items.length === 0 ? <Empty>No transactions yet.</Empty> : null}
          {(h.data?.items ?? []).slice(0, 4).map((t, i) => (
            <div className="tx" key={i}><span>{t.description}</span><b>{t.direction === 'IN' ? '+' : '−'}{rm(t.amount)}</b></div>
          ))}
        </section>
      </div>
    </DashboardShell>
  );
}
