'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pager, Pill, Spinner, usePaged } from '@/components/dash/ui';
import { get, post, niceDate, rm } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Dep = { id: string; reference: string; amount: string; status: string; bankReference: string | null; transferDate: string | null; investorName: string; kycStatus: string; repeatedBankReference: boolean; createdAt: string };
const TABS = ['UNDER_REVIEW', 'PENDING', 'APPROVED', 'REJECTED'];

export default function AdminDeposits() {
  const [tab, setTab] = useState('UNDER_REVIEW');
  const l = useLoad<Dep[]>(`/admin/deposits?status=${tab}`);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [min, setMin] = useState('');
  const rows = (l.data ?? []).filter((d) => (!q || `${d.investorName} ${d.reference} ${d.bankReference ?? ''}`.toLowerCase().includes(q.toLowerCase())) && (!from || d.createdAt.slice(0, 10) >= from) && (!to || d.createdAt.slice(0, 10) <= to) && (!min || Number(d.amount) >= Number(min)));
  const pg = usePaged(rows);

  async function receipt(id: string) {
    try { const d = await get<{ receiptUrl: string | null }>(`/admin/deposits/${id}`); if (d.receiptUrl) window.open(d.receiptUrl, '_blank'); else alert('No receipt was sent.'); } catch (e) { setError(e instanceof Error ? e.message : 'Could not open.'); }
  }
  async function decide(id: string, ok: boolean) {
    setError(null);
    let note: string | undefined;
    if (!ok) { note = prompt('Why is this deposit rejected? The investor will see this.') ?? undefined; if (!note) return; }
    else if (!confirm('Approve this deposit? The money will be added to the investor wallet.')) return;
    try { await post(`/admin/deposits/${id}/${ok ? 'approve' : 'reject'}`, { note }); await l.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); }
  }
  return (
    <DashboardShell title="Deposits" role="SUPER_ADMIN" nav={adminNav}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        {TABS.map((t) => <button key={t} className={`btn ${t === tab ? 'btn-gold' : ''}`} onClick={() => setTab(t)}>{t.replace('_', ' ')}</button>)}
      </div>
      <div className="toolbar">
        <input placeholder="Search investor, reference, bank reference" value={q} onChange={(e) => setQ(e.target.value)} />
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" /><input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" /><input type="number" placeholder="Minimum amount" value={min} onChange={(e) => setMin(e.target.value)} />
        {q || from || to || min ? <button className="btn" onClick={() => { setQ(''); setFrom(''); setTo(''); setMin(''); }}>Clear filters</button> : null}
        <button className="btn" onClick={() => import('@/lib/api').then((m) => m.download('/admin/report/deposits?format=csv', 'deposits.csv')).catch((e) => setError(e.message))}>Export</button>
      </div>
      <Err>{error ?? l.error}</Err>
      {l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        {l.data && rows.length === 0 ? <Empty>Nothing here.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Reference</th><th>Investor</th><th>Amount</th><th>Bank reference</th><th>Date</th><th>Status</th><th /></tr></thead><tbody>
            {pg.slice.map((d) => (
              <tr key={d.id}>
                <td>{d.reference}</td><td>{d.investorName}</td><td><b>{rm(d.amount)}</b></td>
                <td>{d.bankReference ?? '—'}{d.repeatedBankReference ? <div style={{ color: '#b42318', fontSize: 12 }}>⚠ This bank reference was used before</div> : null}</td>
                <td>{d.transferDate ? niceDate(d.transferDate) : '—'}</td><td><Pill text={d.status} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {d.status === 'UNDER_REVIEW' ? <>
                    <button className="btn" style={{ padding: '6px 10px' }} onClick={() => receipt(d.id)}>Receipt</button>{' '}
                    <button className="btn btn-gold" style={{ padding: '6px 10px' }} onClick={() => decide(d.id, true)}>Approve</button>{' '}
                    <button className="btn" style={{ padding: '6px 10px' }} onClick={() => decide(d.id, false)}>Reject</button>
                  </> : null}
                </td>
              </tr>
            ))}
          </tbody></table></div>
        )}
        <Pager {...pg} />
      </section>
    </DashboardShell>
  );
}
