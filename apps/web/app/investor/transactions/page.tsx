'use client';
import { useEffect, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pill } from '@/components/dash/ui';
import { get, niceDate, rm } from '@/lib/api';
import { investorNav } from '@/lib/nav';

type Row = { date: string; type: string; description: string; reference: string | null; direction: 'IN' | 'OUT'; amount: string; balanceAfter: string };

export default function Transactions() {
  const [rows, setRows] = useState<Row[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      setBusy(true);
      try {
        const r = await get<{ items: Row[]; hasMore: boolean }>(`/investor/wallet/history?page=${page}`);
        if (live) { setRows((o) => (page === 1 ? r.items : [...o, ...r.items])); setMore(r.hasMore); }
      } catch (e) { if (live) setError(e instanceof Error ? e.message : 'Something went wrong.'); } finally { if (live) setBusy(false); }
    })();
    return () => { live = false; };
  }, [page]);

  return (
    <DashboardShell title="Transaction History" role="INVESTOR" nav={investorNav}>
      <Err>{error}</Err>
      <section className="panel">
        {!busy && rows.length === 0 ? <Empty>No transactions yet.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Date</th><th>Description</th><th>Type</th><th>Amount</th><th>Balance after</th></tr></thead><tbody>
            {rows.map((t, i) => (
              <tr key={i}><td>{niceDate(t.date)}</td><td>{t.description}</td><td><Pill text={t.type} /></td>
                <td><b style={{ color: t.direction === 'IN' ? '#138a5b' : '#b42318' }}>{t.direction === 'IN' ? '+' : '−'}{rm(t.amount)}</b></td><td>{rm(t.balanceAfter)}</td></tr>
            ))}
          </tbody></table></div>
        )}
        {more ? <button className="btn" style={{ marginTop: 14 }} disabled={busy} onClick={() => setPage((p) => p + 1)}>{busy ? 'Loading…' : 'Load more'}</button> : null}
      </section>
    </DashboardShell>
  );
}
