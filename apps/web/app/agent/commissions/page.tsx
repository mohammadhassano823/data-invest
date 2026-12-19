'use client';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, rm } from '@/lib/api';
import { agentNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type C = { id: string; investment: string; investor: string; invested: string; ratePercent: string; amount: string; status: string; paymentReference: string | null; createdAt: string };
export default function AgentCommissions() {
  const l = useLoad<C[]>('/agent/commissions');
  return (
    <DashboardShell title="Commission" role="AGENT" nav={agentNav}>
      <Err>{l.error}</Err>{l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        {l.data?.length === 0 ? <Empty>No commission yet.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Date</th><th>Investor</th><th>Invested</th><th>Rate</th><th>Commission</th><th>Status</th><th>Payment reference</th></tr></thead><tbody>
            {l.data?.map((c) => <tr key={c.id}><td>{niceDate(c.createdAt)}</td><td>{c.investor}</td><td>{rm(c.invested)}</td><td>{c.ratePercent}%</td><td><b>{rm(c.amount)}</b></td><td><Pill text={c.status} /></td><td>{c.paymentReference ?? '—'}</td></tr>)}
          </tbody></table></div>
        )}
      </section>
    </DashboardShell>
  );
}
