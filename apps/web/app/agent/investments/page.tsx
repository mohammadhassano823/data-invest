'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pager, Pill, Spinner, usePaged } from '@/components/dash/ui';
import { niceDate } from '@/lib/api';
import { agentNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type R = { id: string; customer: string; reference: string; plan: string; amount: string; startDate: string | null; maturityDate: string | null; status: string };

export default function AgentInvestments() {
  const [status, setStatus] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [q, setQ] = useState('');
  const l = useLoad<R[]>(`/agent/investments?${status ? `status=${status}&` : ''}${from ? `from=${from}&` : ''}${to ? `to=${to}` : ''}`);
  const rows = (l.data ?? []).filter((r) => !q || `${r.customer} ${r.plan} ${r.reference}`.toLowerCase().includes(q.toLowerCase()));
  const pg = usePaged(rows);
  return (
    <DashboardShell title="Customer Investments" role="AGENT" nav={agentNav}>
      <div className="toolbar">
        <input placeholder="Search customer, plan, reference" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option>{['UNDER_REVIEW', 'ACTIVE', 'MATURED', 'COMPLETED', 'REJECTED', 'CANCELLED'].map((s) => <option key={s}>{s}</option>)}</select>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" /><input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        {q || status || from || to ? <button className="btn" onClick={() => { setQ(''); setStatus(''); setFrom(''); setTo(''); }}>Clear filters</button> : null}
      </div>
      <Err>{l.error}</Err>{l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        {l.data && rows.length === 0 ? <Empty>No investments to show.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Customer</th><th>Reference</th><th>Plan</th><th>Amount</th><th>Start</th><th>Maturity</th><th>Status</th></tr></thead><tbody>
            {pg.slice.map((r) => <tr key={r.id}><td>{r.customer}</td><td>{r.reference}</td><td>{r.plan}</td><td>{r.amount}</td><td>{r.startDate ? niceDate(r.startDate) : '—'}</td><td>{r.maturityDate ? niceDate(r.maturityDate) : '—'}</td><td><Pill text={r.status} /></td></tr>)}
          </tbody></table></div>
        )}
        <Pager {...pg} />
      </section>
    </DashboardShell>
  );
}
