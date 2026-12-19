'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pager, Pill, Spinner, usePaged } from '@/components/dash/ui';
import { post, niceDate, rm } from '@/lib/api';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Inv = { id: string; reference: string; status: string; planName: string; amount: string; projectedProfit: string; totalReturn: string; startDate: string; maturityDate: string; rejectionReason: string | null };

function List() {
  const isNew = useSearchParams().get('new') === '1';
  const l = useLoad<Inv[]>('/investor/investments');
  const [status, setStatus] = useState(''); const [q, setQ] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const rows = useMemo(() => (l.data ?? []).filter((i) => (!status || i.status === status) && (!q || `${i.planName} ${i.reference}`.toLowerCase().includes(q.toLowerCase())) && (!from || i.maturityDate >= from) && (!to || i.maturityDate <= to)), [l.data, status, q, from, to]);
  const pg = usePaged(rows);
  async function coolOff(id: string) {
    if (!confirm('Cancel this running investment? If the money is still in the bank account it goes back to your wallet.')) return;
    try { await post(`/investor/investments/${id}/cooling-off`); await l.reload(); } catch (e) { alert(e instanceof Error ? e.message : 'Could not cancel.'); }
  }
  async function cancel(id: string) {
    if (!confirm('Cancel this request? The money goes back to your wallet.')) return;
    try { await post(`/investor/investments/${id}/cancel`); await l.reload(); } catch (e) { alert(e instanceof Error ? e.message : 'Could not cancel.'); }
  }
  return (
    <>
      {isNew ? <Note>Your request was sent. The money is held in your wallet until we approve it.</Note> : null}
      <Err>{l.error}</Err>
      {l.busy && !l.data ? <Spinner /> : null}
      <div className="toolbar">
        <input placeholder="Search plan or reference" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option>{['UNDER_REVIEW', 'ACTIVE', 'MATURED', 'RETURN_PROCESSING', 'COMPLETED', 'REJECTED', 'CANCELLED'].map((s) => <option key={s}>{s}</option>)}</select>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Maturity from" /><input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Maturity to" />
        {q || status || from || to ? <button className="btn" onClick={() => { setQ(''); setStatus(''); setFrom(''); setTo(''); }}>Clear filters</button> : null}
      </div>
      <section className="panel">
        {l.data && rows.length === 0 ? <Empty>No investments to show.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Reference</th><th>Plan</th><th>Invested</th><th>Profit</th><th>Total</th><th>Starts</th><th>Paid on</th><th>Status</th><th /></tr></thead><tbody>
            {pg.slice.map((i) => (
              <tr key={i.id}>
                <td><Link href={`/investor/investments/${i.id}`}><b>{i.reference}</b></Link></td><td>{i.planName}</td><td>{rm(i.amount)}</td><td>{rm(i.projectedProfit)}</td><td><b>{rm(i.totalReturn)}</b></td>
                <td>{niceDate(i.startDate)}</td><td>{niceDate(i.maturityDate)}</td>
                <td><Pill text={i.status} />{i.rejectionReason ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>{i.rejectionReason}</div> : null}</td>
                <td>{i.status === 'UNDER_REVIEW' || i.status === 'PENDING' ? <button className="btn" style={{ padding: '6px 12px' }} onClick={() => cancel(i.id)}>Cancel</button> : i.status === 'ACTIVE' ? <button className="btn" style={{ padding: '6px 12px' }} onClick={() => coolOff(i.id)}>Cancel (cooling-off)</button> : null}</td>
              </tr>
            ))}
          </tbody></table></div>
        )}
        <Pager {...pg} />
      </section>
    </>
  );
}

export default function Investments() {
  return (
    <DashboardShell title="My Investments" role="INVESTOR" nav={investorNav}>
      <Suspense fallback={<Spinner />}><List /></Suspense>
    </DashboardShell>
  );
}
