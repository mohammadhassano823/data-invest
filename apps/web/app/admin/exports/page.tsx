'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pager, Spinner, usePaged } from '@/components/dash/ui';
import { download } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type R = { name: string; title: string; totals: Record<string, string | number>; columns: string[]; rows: (string | number)[][] };
const NAMES: [string, string][] = [['daily', 'Daily report'], ['summary', 'Daily and monthly summary'], ['investors', 'Investors'], ['agents', 'Agents'], ['plans', 'Plans'], ['maturity', 'Maturity'], ['obligations', 'Obligations'], ['deposits', 'Deposits'], ['withdrawals', 'Withdrawals'], ['balance-check', 'Balance check'], ['audit', 'Audit']];
const label = (k: string) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

export default function Exports() {
  const [name, setName] = useState('summary'); const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [status, setStatus] = useState(''); const [planId, setPlanId] = useState(''); const [agentId, setAgentId] = useState('');
  const plans = useLoad<{ id: string; code: string; name: string }[]>('/admin/plans');
  const agents = useLoad<{ id: string; fullName?: string; name?: string }[]>('/admin/agents');
  const qs = `${from ? `from=${from}&` : ''}${to ? `to=${to}&` : ''}${status ? `status=${status}&` : ''}${planId ? `planId=${planId}&` : ''}${agentId ? `agentId=${agentId}&` : ''}`;
  const r = useLoad<R>(`/admin/report/${name}?${qs}`);
  const [err, setErr] = useState<string | null>(null);
  const pg = usePaged(r.data?.rows);
  const exp = (format: 'csv' | 'xlsx') => download(`/admin/report/${name}?${qs}format=${format}`, `${name}.${format}`).catch((e) => setErr(e.message));
  return (
    <DashboardShell title="Reports & Exports" role="SUPER_ADMIN" nav={adminNav}>
      <div className="toolbar">
        <select value={name} onChange={(e) => setName(e.target.value)} aria-label="Report">{NAMES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" /><input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        <select value={planId} onChange={(e) => setPlanId(e.target.value)} aria-label="Plan"><option value="">All plans</option>{plans.data?.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select>
        <select value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="Agent"><option value="">All agents</option>{agents.data?.map((a) => <option key={a.id} value={a.id}>{a.fullName ?? a.name}</option>)}</select>
        <input placeholder="Status" value={status} onChange={(e) => setStatus(e.target.value.toUpperCase())} />
        {from || to || planId || agentId || status ? <button className="btn" onClick={() => { setFrom(''); setTo(''); setPlanId(''); setAgentId(''); setStatus(''); }}>Clear filters</button> : null}
        <button className="btn btn-gold" onClick={() => exp('csv')}>Export CSV</button><button className="btn" onClick={() => exp('xlsx')}>Export Excel</button>
      </div>
      <Err>{r.error ?? err}</Err>{r.busy && !r.data ? <Spinner /> : null}
      {r.data ? (
        <>
          <div className="cards c4">{Object.entries(r.data.totals).map(([k, v]) => <div className="kpi t-blue" key={k}><div><b>{String(v)}</b><span>{label(k)}</span></div></div>)}</div>
          <section className="panel" style={{ marginTop: 14 }}>
            <h2>{r.data.title}</h2>
            {r.data.rows.length === 0 ? <Empty>No rows in this period.</Empty> : (
              <div className="dtable-wrap"><table className="dtable"><thead><tr>{r.data.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>
                {pg.slice.map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j}>{String(c)}</td>)}</tr>)}
              </tbody></table></div>
            )}
            <Pager {...pg} />
          </section>
        </>
      ) : null}
    </DashboardShell>
  );
}
