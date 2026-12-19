'use client';
import Link from 'next/link';
import DashboardShell from '@/components/DashboardShell';
import { Icon } from '@/components/Icons';
import { Empty, Err, KycBanner, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, rm } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Wallet = { available: string; reserved: string; invested: string };
type Inv = { id: string; planName: string; status: string; amount: string; projectedProfit: string; maturityDate: string };
type Hist = { items: { date: string; description: string; direction: 'IN' | 'OUT'; amount: string }[] };
type Port = { totals: { profitReceived: string; profitPending: string } };
type Ann = { id: string; title: string; message: string; sentAt: string };

export default function Investor() {
  const { me } = useAuth();
  const w = useLoad<Wallet>('/investor/wallet');
  const inv = useLoad<Inv[]>('/investor/investments');
  const h = useLoad<Hist>('/investor/wallet/history');
  const p = useLoad<Port>('/investor/portfolio');
  const an = useLoad<Ann[]>('/announcements');

  const active = (inv.data ?? []).filter((i) => i.status === 'ACTIVE');
  const next = [...active].sort((a, b) => a.maturityDate.localeCompare(b.maturityDate))[0];
  const left = (d: string) => Math.max(0, Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000));
  const principal = active.reduce((s, i) => s + Number(i.amount), 0);

  return (
    <DashboardShell title="Home" role="INVESTOR" nav={investorNav}>
      <KycBanner status={me?.investor?.kycStatus} />
      {w.busy && !w.data ? <Spinner /> : null}
      <Err>{w.error ?? inv.error}</Err>
      <div className="toolbar">
        <Link href="/investor/deposit" className="btn btn-gold">Deposit</Link>
        <Link href="/investor/plans" className="btn btn-gold">Invest</Link>
        <Link href="/investor/withdraw" className="btn">Withdraw</Link>
        {me?.investor?.kycStatus !== 'APPROVED' ? <Link href="/investor/kyc" className="btn">Complete KYC</Link> : null}
      </div>
      <div className="cards c4">
        <div className="kpi t-mint"><span className="ico"><Icon name="wallet" size={22} /></span><div><b>{rm(w.data?.available)}</b><span>Available balance</span></div></div>
        <div className="kpi t-sand"><span className="ico"><Icon name="lock" size={22} /></span><div><b>{rm(w.data?.reserved)}</b><span>Reserved balance</span></div></div>
        <div className="kpi t-blue"><span className="ico"><Icon name="chart" size={22} /></span><div><b>{rm(principal)}</b><span>Active principal</span></div></div>
        <div className="kpi t-sky"><span className="ico"><Icon name="coin" size={22} /></span><div><b>{rm(p.data?.totals.profitPending)}</b><span>Projected return (not yet paid)</span></div></div>
      </div>
      <div className="cards c4" style={{ marginTop: 14 }}>
        <div className="kpi t-mint"><span className="ico"><Icon name="check" size={22} /></span><div><b>{rm(p.data?.totals.profitReceived)}</b><span>Paid return</span></div></div>
        <div className="kpi t-sand"><span className="ico"><Icon name="calendar" size={22} /></span><div><b>{next ? niceDate(next.maturityDate) : '—'}</b><span>Next maturity{next ? ` · ${left(next.maturityDate)} days left` : ''}</span></div></div>
      </div>
      <div className="grid-2" style={{ marginTop: 16 }}>
        <section className="panel">
          <div className="panel-head"><h2>Active investments</h2><Link href="/investor/investments">View all</Link></div>
          {inv.data && active.length === 0 ? <Empty>You have no active investment. <Link href="/investor/plans"><b>See the plans</b></Link></Empty> : (
            <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Plan</th><th>Amount</th><th>Projected profit</th><th>Countdown</th><th>Status</th></tr></thead><tbody>
              {active.slice(0, 5).map((i) => <tr key={i.id}><td><Link href={`/investor/investments/${i.id}`}>{i.planName}</Link></td><td>{rm(i.amount)}</td><td>{rm(i.projectedProfit)}</td><td>{left(i.maturityDate)} days</td><td><Pill text={i.status} /></td></tr>)}
            </tbody></table></div>
          )}
        </section>
        <section className="panel">
          <div className="tx-head"><span>Last 5 activities</span><Link href="/investor/wallet">View all &gt;</Link></div>
          {h.data?.items.length === 0 ? <Empty>No activity yet.</Empty> : null}
          {(h.data?.items ?? []).slice(0, 5).map((t, i) => <div className="tx" key={i}><span>{t.description}<small style={{ color: 'var(--muted)' }}> · {niceDate(t.date)}</small></span><b>{t.direction === 'IN' ? '+' : '−'}{rm(t.amount)}</b></div>)}
          <h2 style={{ marginTop: 18 }}>Announcements</h2>
          {an.data?.length === 0 ? <Empty>No announcements.</Empty> : null}
          {(an.data ?? []).map((a) => <div key={a.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}><b>{a.title}</b><div style={{ fontSize: 13 }}>{a.message}</div></div>)}
        </section>
      </div>
      <p style={{ color: 'var(--muted)', fontSize: 13 }}>Projected and accrued amounts are never added to your paid or available money.</p>
    </DashboardShell>
  );
}
