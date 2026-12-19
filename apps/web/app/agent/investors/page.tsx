'use client';
import Link from 'next/link';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pager, Spinner, usePaged } from '@/components/dash/ui';
import { rm } from '@/lib/api';
import { agentNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type R = { id: string; name: string; email: string; phone: string; joined: string; kycStatus: string; investments: number; invested: string; profitReceived: string; loss: string; netResult: string; netIsLoss: boolean };

export default function AgentInvestors() {
  const l = useLoad<R[]>('/agent/investors');
  const [q, setQ] = useState(''); const [kyc, setKyc] = useState(''); const [inv, setInv] = useState(''); const [from, setFrom] = useState('');
  const rows = (l.data ?? []).filter((r) => (!q || r.name.toLowerCase().includes(q.toLowerCase())) && (!kyc || r.kycStatus === kyc) && (!inv || (inv === 'with' ? r.investments > 0 : r.investments === 0)) && (!from || r.joined >= from));
  const pg = usePaged(rows);
  return (
    <DashboardShell title="My Investors" role="AGENT" nav={agentNav}>
      <div className="toolbar">
        <input placeholder="Search name" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={kyc} onChange={(e) => setKyc(e.target.value)} aria-label="KYC status"><option value="">Any KYC status</option>{['NOT_SUBMITTED', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED'].map((k) => <option key={k}>{k}</option>)}</select>
        <select value={inv} onChange={(e) => setInv(e.target.value)} aria-label="Investments"><option value="">With or without investment</option><option value="with">With investment</option><option value="without">Without investment</option></select>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Joined from" />
        {q || kyc || inv || from ? <button className="btn" onClick={() => { setQ(''); setKyc(''); setInv(''); setFrom(''); }}>Clear filters</button> : null}
      </div>
      <Err>{l.error}</Err>{l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        {l.data?.length === 0 ? <Empty>No investors yet. Share your referral link from the dashboard.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Name</th><th>Contact</th><th>Invested</th><th>Profit</th><th>Loss</th><th>Net</th><th /></tr></thead><tbody>
            {pg.slice.map((r) => <tr key={r.id}><td><b>{r.name}</b><div style={{ fontSize: 12, color: 'var(--muted)' }}>Joined {r.joined}</div></td><td>{r.email}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.phone}</div></td>
              <td>{rm(r.invested)}</td><td className="gain">{rm(r.profitReceived)}</td><td className={Number(r.loss) > 0 ? 'lossc' : ''}>{rm(r.loss)}</td>
              <td className={r.netIsLoss ? 'lossc' : 'gain'}>{r.netIsLoss ? '−' : ''}{rm(r.netResult)}</td><td><Link className="btn" style={{ padding: '6px 12px' }} href={`/agent/investors/${r.id}`}>Open</Link></td></tr>)}
          </tbody></table></div>
        )}
        <Pager {...pg} />
      </section>
    </DashboardShell>
  );
}
