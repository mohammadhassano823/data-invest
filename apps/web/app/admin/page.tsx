'use client';
import Link from 'next/link';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Icon } from '@/components/Icons';
import { Alerts, Err, Spinner } from '@/components/dash/ui';
import { rm } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type D = {
  cards: { totalInvestors: number; newThisMonth: number; activePrincipal: string; depositsToday: { count: number; amount: string }; withdrawalsToday: { count: number; amount: string }; returnsDueIn7Days: { count: number; amount: string }; profitAvailable: string; fundingGap: string };
  charts: { monthly: { month: string; deposits: string; withdrawals: string }[]; byPlan: { plan: string; investments: number; amount: string }[] };
  alerts: { level: 'warn' | 'bad' | 'info'; text: string; link?: string }[]; realMoney: { switchedOn: boolean; open: boolean; testMode: boolean };
};

export default function Admin() {
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const d = useLoad<D>(`/admin/dashboard?${from ? `from=${from}&` : ''}${to ? `to=${to}` : ''}`);
  const c = d.data?.cards;
  const max = Math.max(1, ...(d.data?.charts.monthly ?? []).flatMap((m) => [Number(m.deposits), Number(m.withdrawals)]));
  const maxPlan = Math.max(1, ...(d.data?.charts.byPlan ?? []).map((p) => Number(p.amount)));
  const gap = Number(c?.fundingGap ?? 0) > 0;
  return (
    <DashboardShell title="Dashboard" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{d.error}</Err>{d.busy && !d.data ? <Spinner /> : null}
      {d.data ? <Alerts items={d.data.alerts} /> : null}
      <div className="toolbar"><span>Chart period:</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" /><input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />{from || to ? <button className="btn" onClick={() => { setFrom(''); setTo(''); }}>Clear filters</button> : null}<Link className="btn btn-gold" href="/admin/approvals">Open approvals</Link></div>
      <div className="cards c4">
        <div className="kpi t-blue"><span className="ico"><Icon name="users" size={22} /></span><div><b>{c?.totalInvestors ?? '…'}</b><span>Total investors</span></div></div>
        <div className="kpi t-mint"><span className="ico"><Icon name="users" size={22} /></span><div><b>{c?.newThisMonth ?? '…'}</b><span>New this month</span></div></div>
        <div className="kpi t-sand"><span className="ico"><Icon name="chart" size={22} /></span><div><b>{rm(c?.activePrincipal)}</b><span>Active principal</span></div></div>
        <div className="kpi t-sky"><span className="ico"><Icon name="deposit" size={22} /></span><div><b>{rm(c?.depositsToday.amount)}</b><span>Deposits today ({c?.depositsToday.count ?? 0})</span></div></div>
      </div>
      <div className="cards c4" style={{ marginTop: 14 }}>
        <div className="kpi t-blue"><span className="ico"><Icon name="coin" size={22} /></span><div><b>{rm(c?.withdrawalsToday.amount)}</b><span>Withdrawals today ({c?.withdrawalsToday.count ?? 0})</span></div></div>
        <div className="kpi t-mint"><span className="ico"><Icon name="calendar" size={22} /></span><div><b>{rm(c?.returnsDueIn7Days.amount)}</b><span>Returns due in 7 days ({c?.returnsDueIn7Days.count ?? 0})</span></div></div>
        <div className="kpi t-sand"><span className="ico"><Icon name="coin" size={22} /></span><div><b>{rm(c?.profitAvailable)}</b><span>Profit available</span></div></div>
        <div className={`kpi ${gap ? 't-sand' : 't-mint'}`}><span className="ico"><Icon name="shield" size={22} /></span><div><b style={{ color: gap ? '#b42318' : undefined }}>{rm(c?.fundingGap)}</b><span>Funding gap</span></div></div>
      </div>
      <div className="grid-2" style={{ marginTop: 16 }}>
        <section className="panel"><h2>Deposits and withdrawals by month</h2>
          {d.data?.charts.monthly.length === 0 ? <p style={{ color: 'var(--muted)' }}>No money movements in this period.</p> : (
            <div className="bars" role="img" aria-label="Deposits and withdrawals by month">
              {d.data?.charts.monthly.map((m) => <div className="col" key={m.month} title={`${m.month}: deposits ${rm(m.deposits)}, withdrawals ${rm(m.withdrawals)}`}><i style={{ height: `${(Number(m.deposits) / max) * 100}%`, background: '#168BFF' }} /><i style={{ height: `${(Number(m.withdrawals) / max) * 100}%`, background: '#F59E0B' }} /></div>)}
            </div>
          )}
          <small style={{ color: 'var(--muted)' }}>Months: {d.data?.charts.monthly.map((m) => m.month).join(' · ')}. Blue = deposits, orange = withdrawals. Hover a bar for the amounts.</small>
        </section>
        <section className="panel"><h2>Investments by plan</h2>
          {d.data?.charts.byPlan.length === 0 ? <p style={{ color: 'var(--muted)' }}>No investments yet.</p> : d.data?.charts.byPlan.map((p) => (
            <div key={p.plan} style={{ margin: '8px 0' }}><div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><span>{p.plan} ({p.investments})</span><b>{rm(p.amount)}</b></div><div style={{ background: '#e8edf7', borderRadius: 6, height: 8 }}><div style={{ width: `${(Number(p.amount) / maxPlan) * 100}%`, background: '#168BFF', height: 8, borderRadius: 6 }} /></div></div>
          ))}
        </section>
      </div>
    </DashboardShell>
  );
}
