'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, rm } from '@/lib/api';
import { agentNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type C = { id: string; type: 'DIRECT' | 'REFERRAL'; sourceAgent: string | null; investment: string; plan: string; investor: string; invested: string; ratePercent: string; fixedAmount: string | null; amount: string; status: string; paymentReference: string | null; paidAt: string | null; reversalReason: string | null; createdAt: string };
type Split = { pending: string; approved: string; paid: string; reversed: string };
type Sum = { directCommission: Split; referralCommission: Split };
type Rec = { name: string; status: string; joined: string; customers: number; referralCommission: Split };

function Totals({ title, s }: { title: string; s?: Split }) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      <div className="kv"><div><span>Waiting for approval</span><b>{rm(s?.pending ?? '0')}</b></div><div><span>Approved, to be paid</span><b>{rm(s?.approved ?? '0')}</b></div><div><span>Paid</span><b>{rm(s?.paid ?? '0')}</b></div><div><span>Cancelled</span><b>{rm(s?.reversed ?? '0')}</b></div></div>
    </section>
  );
}

export default function AgentCommissions() {
  const [type, setType] = useState('');
  const l = useLoad<C[]>(`/agent/commissions${type ? `?type=${type}` : ''}`);
  const sum = useLoad<Sum>('/agent/summary');
  const rec = useLoad<Rec[]>('/agent/recruits');
  return (
    <DashboardShell title="Commission" role="AGENT" nav={agentNav}>
      <Err>{l.error}</Err>{l.busy && !l.data ? <Spinner /> : null}
      <div className="grid-2" style={{ marginBottom: 18 }}>
        <Totals title="Direct commission (your own customers)" s={sum.data?.directCommission} />
        <Totals title="Referral commission (agents you recruited)" s={sum.data?.referralCommission} />
      </div>
      {rec.data && rec.data.length > 0 ? (
        <section className="panel" style={{ marginBottom: 18 }}>
          <h2>Agents you recruited</h2>
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Agent</th><th>Status</th><th>Joined</th><th>Customers</th><th>Referral commission paid</th><th>Waiting</th></tr></thead><tbody>
            {rec.data.map((r) => <tr key={r.name + r.joined}><td>{r.name}</td><td><Pill text={r.status} /></td><td>{r.joined}</td><td>{r.customers}</td><td>{rm(r.referralCommission.paid)}</td><td>{rm(r.referralCommission.pending)}</td></tr>)}
          </tbody></table></div>
        </section>
      ) : null}
      <section className="panel">
        <div className="toolbar"><h2 style={{ margin: 0 }}>History</h2>
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Type"><option value="">All</option><option value="DIRECT">Direct</option><option value="REFERRAL">Referral</option></select></div>
        {l.data?.length === 0 ? <Empty>No commission yet.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Date</th><th>Type</th><th>Customer</th><th>Plan</th><th>Invested</th><th>Rate</th><th>Commission</th><th>Status</th><th>Payment</th></tr></thead><tbody>
            {l.data?.map((c) => (
              <tr key={c.id}><td>{niceDate(c.createdAt)}</td><td>{c.type === 'REFERRAL' ? 'Referral' : 'Direct'}{c.type === 'REFERRAL' && c.sourceAgent ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>via {c.sourceAgent}</div> : null}</td><td>{c.investor}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{c.investment}</div></td><td>{c.plan}</td><td>{rm(c.invested)}</td>
                <td>{c.fixedAmount ? `${rm(c.fixedAmount)} fixed` : `${c.ratePercent}%`}</td><td><b>{rm(c.amount)}</b></td><td><Pill text={c.status} />{c.reversalReason ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>{c.reversalReason}</div> : null}</td>
                <td>{c.paymentReference ?? '—'}{c.paidAt ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>{niceDate(c.paidAt)}</div> : null}</td></tr>
            ))}
          </tbody></table></div>
        )}
      </section>
    </DashboardShell>
  );
}
