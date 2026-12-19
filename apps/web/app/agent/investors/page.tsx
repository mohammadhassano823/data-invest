'use client';
import Link from 'next/link';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Spinner } from '@/components/dash/ui';
import { rm } from '@/lib/api';
import { agentNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type R = { id: string; name: string; email: string; phone: string; joined: string; investments: number; invested: string; profitReceived: string; loss: string; netResult: string; netIsLoss: boolean };

export default function AgentInvestors() {
  const l = useLoad<R[]>('/agent/investors');
  return (
    <DashboardShell title="My Investors" role="AGENT" nav={agentNav}>
      <Err>{l.error}</Err>{l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        {l.data?.length === 0 ? <Empty>No investors yet. Share your referral link from the dashboard.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Name</th><th>Contact</th><th>Invested</th><th>Profit</th><th>Loss</th><th>Net</th><th /></tr></thead><tbody>
            {l.data?.map((r) => <tr key={r.id}><td><b>{r.name}</b><div style={{ fontSize: 12, color: 'var(--muted)' }}>Joined {r.joined}</div></td><td>{r.email}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.phone}</div></td>
              <td>{rm(r.invested)}</td><td className="gain">{rm(r.profitReceived)}</td><td className={Number(r.loss) > 0 ? 'lossc' : ''}>{rm(r.loss)}</td>
              <td className={r.netIsLoss ? 'lossc' : 'gain'}>{r.netIsLoss ? '−' : ''}{rm(r.netResult)}</td><td><Link className="btn" style={{ padding: '6px 12px' }} href={`/agent/investors/${r.id}`}>Open</Link></td></tr>)}
          </tbody></table></div>
        )}
      </section>
    </DashboardShell>
  );
}
