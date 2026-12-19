'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Spinner } from '@/components/dash/ui';
import { rm } from '@/lib/api';
import { agentNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type R = { month: string; registrations: number; approvedCustomers: number; investments: number; invested: string };

export default function Performance() {
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const l = useLoad<R[]>(`/agent/performance?${from ? `from=${from}&` : ''}${to ? `to=${to}` : ''}`);
  function exportCsv() {
    const csv = ['Month,Registrations,Approved customers,Investments,Invested (RM)', ...(l.data ?? []).map((r) => [r.month, r.registrations, r.approvedCustomers, r.investments, r.invested].join(','))].join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'performance.csv'; a.click();
  }
  return (
    <DashboardShell title="Performance" role="AGENT" nav={agentNav}>
      <div className="toolbar">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" /><input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        {from || to ? <button className="btn" onClick={() => { setFrom(''); setTo(''); }}>Clear filters</button> : null}
        <button className="btn" onClick={exportCsv} disabled={!l.data?.length}>Export</button>
      </div>
      <Err>{l.error}</Err>{l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        {l.data?.length === 0 ? <Empty>No activity in this period.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Month</th><th>Registrations</th><th>Approved customers</th><th>Investments</th><th>Invested</th></tr></thead><tbody>
            {l.data?.map((r) => <tr key={r.month}><td>{r.month}</td><td>{r.registrations}</td><td>{r.approvedCustomers}</td><td>{r.investments}</td><td>{rm(r.invested)}</td></tr>)}
          </tbody></table></div>
        )}
      </section>
    </DashboardShell>
  );
}
