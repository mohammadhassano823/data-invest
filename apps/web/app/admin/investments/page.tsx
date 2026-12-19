'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pager, Pill, Spinner, usePaged } from '@/components/dash/ui';
import { post, niceDate, rm } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Inv = { id: string; reference: string; status: string; planName: string; amount: string; projectedProfit: string; totalReturn: string; maturityDate: string; investorName: string };
const TABS = ['UNDER_REVIEW', 'ACTIVE', 'COMPLETED', 'REJECTED', 'CANCELLED'];

export default function AdminInvestments() {
  const [tab, setTab] = useState('UNDER_REVIEW');
  const l = useLoad<Inv[]>(`/admin/investments?status=${tab}`);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState(''); const [plan, setPlan] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const rows = (l.data ?? []).filter((i) => (!q || `${i.investorName} ${i.reference}`.toLowerCase().includes(q.toLowerCase())) && (!plan || i.planName === plan) && (!from || i.maturityDate >= from) && (!to || i.maturityDate <= to));
  const pg = usePaged(rows);

  async function decide(id: string, ok: boolean) {
    setError(null);
    let note: string | undefined;
    if (!ok) { note = prompt('Why is this investment rejected? The investor will see this and the money goes back to the wallet.') ?? undefined; if (!note) return; }
    else if (!confirm('Approve this investment? The plan terms and amounts will be locked and the dates set.')) return;
    try { await post(`/admin/investments/${id}/${ok ? 'approve' : 'reject'}`, { note }); await l.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); }
  }
  async function runDaily() {
    try { await post('/admin/investments/run-daily'); await l.reload(); alert('Done. Matured investments were moved forward.'); } catch (e) { setError(e instanceof Error ? e.message : 'Could not run.'); }
  }
  return (
    <DashboardShell title="Investments" role="SUPER_ADMIN" nav={adminNav}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        {TABS.map((t) => <button key={t} className={`btn ${t === tab ? 'btn-gold' : ''}`} onClick={() => setTab(t)}>{t.replace('_', ' ')}</button>)}
        <span style={{ flex: 1 }} />
        <button className="btn" onClick={runDaily} title="This runs by itself every night. Use it only to test.">Run daily check now</button>
      </div>
      <div className="toolbar">
        <input placeholder="Search investor or reference" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={plan} onChange={(e) => setPlan(e.target.value)} aria-label="Plan"><option value="">All plans</option>{[...new Set((l.data ?? []).map((i) => i.planName))].map((p) => <option key={p}>{p}</option>)}</select>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Maturity from" /><input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Maturity to" />
        {q || plan || from || to ? <button className="btn" onClick={() => { setQ(''); setPlan(''); setFrom(''); setTo(''); }}>Clear filters</button> : null}
        <button className="btn" onClick={() => import('@/lib/api').then((m) => m.download(`/admin/report/maturity?format=csv${tab === 'ACTIVE' ? '&status=SCHEDULED' : ''}`, 'investments.csv')).catch((e) => setError(e.message))}>Export</button>
      </div>
      <Err>{error ?? l.error}</Err>
      {l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        {l.data && rows.length === 0 ? <Empty>Nothing here.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Reference</th><th>Investor</th><th>Plan</th><th>Amount</th><th>Profit</th><th>Total</th><th>Paid on</th><th>Status</th><th /></tr></thead><tbody>
            {pg.slice.map((i) => (
              <tr key={i.id}>
                <td>{i.reference}</td><td>{i.investorName}</td><td>{i.planName}</td><td>{rm(i.amount)}</td><td>{rm(i.projectedProfit)}</td><td><b>{rm(i.totalReturn)}</b></td>
                <td>{niceDate(i.maturityDate)}</td><td><Pill text={i.status} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>{i.status === 'UNDER_REVIEW' ? <>
                  <button className="btn btn-gold" style={{ padding: '6px 10px' }} onClick={() => decide(i.id, true)}>Approve</button>{' '}
                  <button className="btn" style={{ padding: '6px 10px' }} onClick={() => decide(i.id, false)}>Reject</button></> : null}</td>
              </tr>
            ))}
          </tbody></table></div>
        )}
        <Pager {...pg} />
      </section>
    </DashboardShell>
  );
}
