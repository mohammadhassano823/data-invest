'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pill } from '@/components/dash/ui';
import { download, get, niceDate, rm } from '@/lib/api';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Row = { date: string; type: string; description: string; reference: string | null; direction: 'IN' | 'OUT'; amount: string; balanceAfter: string };
const TYPES = ['DEPOSIT_APPROVED', 'RESERVE', 'RELEASE', 'INVESTMENT_ACTIVATED', 'RETURN_PAID', 'PRINCIPAL_RETURNED', 'WITHDRAWAL_PAID', 'DIVIDEND_PAID', 'SHARE_ISSUED'];

export default function Wallet() {
  const w = useLoad<{ available: string; reserved: string; invested: string; withdrawable: string }>('/investor/wallet');
  const [rows, setRows] = useState<Row[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const qs = useCallback((p: number) => `page=${p}${type ? `&type=${type}` : ''}${from ? `&from=${from}` : ''}${to ? `&to=${to}` : ''}`, [type, from, to]);

  useEffect(() => {
    let live = true;
    (async () => {
      setBusy(true); setError(null);
      try {
        const r = await get<{ items: Row[]; hasMore: boolean }>(`/investor/wallet/history?${qs(page)}`);
        if (live) { setRows((o) => (page === 1 ? r.items : [...o, ...r.items])); setMore(r.hasMore); }
      } catch (e) { if (live) setError(e instanceof Error ? e.message : 'Something went wrong.'); } finally { if (live) setBusy(false); }
    })();
    return () => { live = false; };
  }, [page, qs]);
  const change = (fn: () => void) => { fn(); setPage(1); };

  return (
    <DashboardShell title="Wallet" role="INVESTOR" nav={investorNav}>
      <Err>{error ?? w.error}</Err>
      <div className="cards c4">
        <div className="kpi t-mint"><div><b>{rm(w.data?.available)}</b><span>Available</span></div></div>
        <div className="kpi t-sand"><div><b>{rm(w.data?.reserved)}</b><span>Reserved (waiting requests)</span></div></div>
        <div className="kpi t-blue"><div><b>{rm(w.data?.invested)}</b><span>Invested</span></div></div>
        <div className="kpi t-sky"><div><b>{rm(w.data?.withdrawable)}</b><span>Withdrawable</span></div></div>
      </div>
      <div className="toolbar">
        <Link href="/investor/deposit" className="btn btn-gold">Deposit</Link>
        <Link href="/investor/withdraw" className="btn btn-navy" style={{ background: '#071B3D', color: '#fff' }}>Withdraw</Link>
        <button className="btn" onClick={() => download(`/investor/wallet/history.csv?${qs(1).replace('page=1', '')}`, 'wallet-history.csv').catch((e) => setError(e.message))}>Download history</button>
      </div>
      <section className="panel">
        <div className="toolbar">
          <select value={type} onChange={(e) => change(() => setType(e.target.value))} aria-label="Type"><option value="">All types</option>{TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ').toLowerCase()}</option>)}</select>
          <input type="date" value={from} onChange={(e) => change(() => setFrom(e.target.value))} aria-label="From" />
          <input type="date" value={to} onChange={(e) => change(() => setTo(e.target.value))} aria-label="To" />
          {type || from || to ? <button className="btn" onClick={() => change(() => { setType(''); setFrom(''); setTo(''); })}>Clear filters</button> : null}
        </div>
        {!busy && rows.length === 0 ? <Empty>No transactions match.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Date</th><th>Reference</th><th>Type</th><th>Money in</th><th>Money out</th><th>Balance after</th></tr></thead><tbody>
            {rows.map((t, i) => (
              <tr key={i}><td>{niceDate(t.date)}</td><td>{t.reference}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{t.description}</div></td><td><Pill text={t.type} /></td>
                <td><b style={{ color: '#138a5b' }}>{t.direction === 'IN' ? rm(t.amount) : ''}</b></td><td><b style={{ color: '#b42318' }}>{t.direction === 'OUT' ? rm(t.amount) : ''}</b></td><td>{rm(t.balanceAfter)}</td></tr>
            ))}
          </tbody></table></div>
        )}
        {busy ? <p>Loading…</p> : null}
        {more ? <button className="btn" style={{ marginTop: 14 }} disabled={busy} onClick={() => setPage((p) => p + 1)}>Load more</button> : null}
      </section>
    </DashboardShell>
  );
}
