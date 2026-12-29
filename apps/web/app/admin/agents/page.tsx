'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pill, Spinner } from '@/components/dash/ui';
import { post, rm } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type A = { recruitedBy: { id: string; name: string } | null; recruits: number; id: string; name: string; email: string; phone: string; country: string; status: string; referralCode: string | null; businessName: string | null; ssmNumber: string | null; businessAddress: string | null; experience: string | null; applied: string; investors: number; invested: string };

export default function AdminAgents() {
  const l = useLoad<A[]>('/admin/agents');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  async function act(a: A, action: 'approve' | 'reject' | 'suspend') {
    let body: object = {};
    if (action !== 'approve') { const reason = prompt(action === 'reject' ? 'Why is this application rejected? The agent will read this.' : 'Why is this agent suspended?'); if (!reason) return; body = { reason }; }
    setError(null); setOk(null);
    try { const r = await post(`/admin/agents/${a.id}/${action}`, body); setOk(action === 'approve' ? `Approved. Referral code: ${r.referralCode}` : 'Done.'); await l.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); }
  }
  async function setRecruiter(a: A) {
    const code = prompt('Registration code of the agent who recruited this agent (leave empty to remove):'); if (code === null) return;
    const rec = code.trim() ? l.data?.find((x) => x.referralCode === code.trim().toUpperCase()) : null;
    if (code.trim() && !rec) { setError('No agent has that code.'); return; }
    const reason = prompt('Why is this being set or changed?'); if (!reason) return;
    setError(null); setOk(null);
    try { await post(`/admin/agents/${a.id}/recruiter`, { recruiterId: rec?.id, reason }); setOk('Saved.'); await l.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); }
  }
  return (
    <DashboardShell title="Agents" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? l.error}</Err><Note>{ok}</Note>{l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        {l.data?.length === 0 ? <Empty>No agent has applied yet.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Agent</th><th>Business</th><th>Status</th><th>Code</th><th>Recruited by</th><th>Investors</th><th>Invested</th><th /></tr></thead><tbody>
            {l.data?.map((a) => (
              <tr key={a.id}>
                <td><b>{a.name}</b><div style={{ fontSize: 12, color: 'var(--muted)' }}>{a.email} · {a.phone} · {a.country}<br />Applied {a.applied}</div></td>
                <td>{a.businessName ?? '—'}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{a.ssmNumber ? `SSM ${a.ssmNumber}` : ''} {a.businessAddress ?? ''}{a.experience ? <><br />{a.experience}</> : null}</div></td>
                <td><Pill text={a.status} /></td><td>{a.referralCode ?? '—'}</td><td>{a.recruitedBy?.name ?? '—'}{a.recruits ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>recruited {a.recruits}</div> : null}</td><td>{a.investors}</td><td>{rm(a.invested)}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {a.status === 'APPLIED' || a.status === 'SUSPENDED' ? <button className="btn btn-gold" style={{ padding: '5px 12px' }} onClick={() => act(a, 'approve')}>{a.status === 'SUSPENDED' ? 'Reinstate' : 'Approve'}</button> : null}{' '}
                  {a.status === 'APPLIED' ? <button className="btn" style={{ padding: '5px 12px' }} onClick={() => act(a, 'reject')}>Reject</button> : null}
                  {a.status === 'APPROVED' ? <button className="btn" style={{ padding: '5px 12px' }} onClick={() => act(a, 'suspend')}>Suspend</button> : null}{' '}
                  <button className="btn" style={{ padding: '5px 12px' }} onClick={() => void setRecruiter(a)}>Set recruiter</button>
                </td>
              </tr>
            ))}
          </tbody></table></div>
        )}
      </section>
    </DashboardShell>
  );
}
