'use client';
import Link from 'next/link';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pill, Spinner } from '@/components/dash/ui';
import { download, rm } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Row = { id: string; name: string; email: string; phone: string; country: string; kycStatus: string; agent: string | null; joined: string; investments: number; invested: string; profitReceived: string; profitPending: string; loss: string; netResult: string; netIsLoss: boolean };

export default function AdminInvestors() {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const l = useLoad<Row[]>(`/admin/investors${term ? `?search=${encodeURIComponent(term)}` : ''}`);
  const [error, setError] = useState<string | null>(null);
  const sum = (k: 'invested' | 'profitReceived' | 'loss') => (l.data ?? []).reduce((s, r) => s + Number(r[k]), 0);
  return (
    <DashboardShell title="Investors" role="SUPER_ADMIN" nav={adminNav}>
      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        <form onSubmit={(e) => { e.preventDefault(); setTerm(q); }} style={{ display: 'flex', gap: 8, flex: 1, minWidth: 260 }}>
          <input className="search-in" placeholder="Search name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, padding: '10px 14px', border: '1.5px solid var(--line)', borderRadius: 10, font: 'inherit' }} />
          <button className="btn btn-gold">Search</button>
        </form>
        <button className="btn" onClick={async () => { try { await download('/admin/reports/investors.csv', 'investors.csv'); } catch (e) { setError(e instanceof Error ? e.message : 'Could not export.'); } }}>Download all (Excel)</button>
      </div>
      <Err>{error ?? l.error}</Err>
      {l.busy && !l.data ? <Spinner /> : null}
      {l.data ? <p style={{ color: 'var(--muted)' }}>{l.data.length} investors · Invested <b>{rm(sum('invested'))}</b> · Profit paid <b className="gain">{rm(sum('profitReceived'))}</b> · Losses <b className="lossc">{rm(sum('loss'))}</b></p> : null}
      <section className="panel">
        {l.data?.length === 0 ? <Empty>No investors found.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Name</th><th>Contact</th><th>Identity</th><th>Agent</th><th>Invested</th><th>Profit</th><th>Loss</th><th>Net</th><th /></tr></thead><tbody>
            {l.data?.map((r) => (
              <tr key={r.id}>
                <td><b>{r.name}</b><div style={{ fontSize: 12, color: 'var(--muted)' }}>Joined {r.joined}</div></td>
                <td>{r.email}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.phone}</div></td>
                <td><Pill text={r.kycStatus} /></td><td>{r.agent ?? '—'}</td>
                <td>{rm(r.invested)}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.investments} investments</div></td>
                <td className="gain">{rm(r.profitReceived)}</td><td className={Number(r.loss) > 0 ? 'lossc' : ''}>{rm(r.loss)}</td>
                <td className={r.netIsLoss ? 'lossc' : 'gain'}>{r.netIsLoss ? '−' : ''}{rm(r.netResult)}</td>
                <td><Link className="btn" style={{ padding: '6px 12px' }} href={`/admin/investors/${r.id}`}>Open</Link></td>
              </tr>
            ))}
          </tbody></table></div>
        )}
      </section>
    </DashboardShell>
  );
}
