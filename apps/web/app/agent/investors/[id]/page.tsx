'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import DashboardShell from '@/components/DashboardShell';
import StatementPanel from '@/components/dash/StatementPanel';
import { Err, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, rm } from '@/lib/api';
import { agentNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type L = { id: string; reference: string; planName: string; status: string; invested: string; maturityDate: string; profitReceived: string; profitPending: string; loss: string; netResult: string };
type D = { name: string; email: string; phone: string; country: string; joined: string; totals: { invested: string; profitReceived: string; loss: string; netResult: string; netIsLoss: boolean }; investments: L[] };

export default function AgentInvestor() {
  const { id } = useParams<{ id: string }>();
  const d = useLoad<D>(`/agent/investors/${id}`);
  const x = d.data;
  return (
    <DashboardShell title={x?.name ?? 'Investor'} role="AGENT" nav={agentNav}>
      <Link href="/agent/investors">← My investors</Link>
      <Err>{d.error}</Err>{d.busy && !x ? <Spinner /> : null}
      {x ? (
        <div className="page-stack" style={{ marginTop: 14 }}>
          <div className="cards c4">
            <div className="kpi t-blue"><div><b>{rm(x.totals.invested)}</b><span>Invested</span></div></div>
            <div className="kpi t-mint"><div><b className="gain">{rm(x.totals.profitReceived)}</b><span>Profit received</span></div></div>
            <div className="kpi t-sand"><div><b className={Number(x.totals.loss) > 0 ? 'lossc' : ''}>{rm(x.totals.loss)}</b><span>Loss</span></div></div>
            <div className="kpi t-sky"><div><b className={x.totals.netIsLoss ? 'lossc' : 'gain'}>{x.totals.netIsLoss ? '−' : ''}{rm(x.totals.netResult)}</b><span>Net result</span></div></div>
          </div>
          <section className="panel">
            <h2>Investments</h2>
            <p style={{ color: 'var(--muted)', fontSize: 13 }}>{x.email} · {x.phone} · {x.country} · joined {x.joined}. ID numbers, addresses and bank details are never shown to agents.</p>
            <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Plan</th><th>Status</th><th>Invested</th><th>Profit received</th><th>Pending</th><th>Loss</th><th>Paid on</th></tr></thead><tbody>
              {x.investments.map((i) => <tr key={i.id}><td>{i.planName}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{i.reference}</div></td><td><Pill text={i.status} /></td><td>{rm(i.invested)}</td><td className="gain">{rm(i.profitReceived)}</td><td>{rm(i.profitPending)}</td><td className={Number(i.loss) > 0 ? 'lossc' : ''}>{rm(i.loss)}</td><td>{niceDate(i.maturityDate)}</td></tr>)}
            </tbody></table></div>
          </section>
          <StatementPanel path={`/agent/investors/${id}/statement`} />
        </div>
      ) : null}
    </DashboardShell>
  );
}
