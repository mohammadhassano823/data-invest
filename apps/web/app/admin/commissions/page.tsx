'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, post, rm, upload } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type C = { id: string; agent: string; investment: string; investor: string; invested: string; ratePercent: string; amount: string; status: string; paymentReference: string | null; createdAt: string };
type St = { enabled: boolean; rules: { id: string; planId: string | null; ratePercent: string; startsOn: string; endsOn: string | null }[] };

export default function AdminCommissions() {
  const l = useLoad<C[]>('/admin/commissions');
  const st = useLoad<St>('/admin/commission');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [rule, setRule] = useState({ ratePercent: '', startsOn: new Date().toISOString().slice(0, 10), reason: '' });
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setOk(null); try { await fn(); setOk(done); await Promise.all([l.reload(), st.reload()]); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); } };

  async function pay(c: C) {
    const ref = prompt('Bank transfer reference for this payment:'); if (!ref) return;
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*,application/pdf';
    input.onchange = () => { const f = input.files?.[0]; if (f) void run(async () => { const up = await upload<{ key: string }>('/admin/proofs', f); await post(`/admin/commissions/${c.id}/pay`, { proofKey: up.key, paymentReference: ref }); }, 'Marked as paid.'); };
    input.click();
  }
  async function toggle() {
    const reason = prompt(st.data?.enabled ? 'Why is commission being switched off?' : 'Commission must only be switched on after the client confirms it in writing. Write who confirmed and when:'); if (!reason) return;
    await run(() => post('/admin/commission/switch', { enabled: !st.data?.enabled, reason }), 'Saved.');
  }
  return (
    <DashboardShell title="Commission" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? l.error}</Err><Note>{ok}</Note>{l.busy && !l.data ? <Spinner /> : null}
      <div className="grid-2" style={{ marginBottom: 18 }}>
        <section className="panel">
          <h2>Commission is {st.data?.enabled ? 'ON' : 'OFF'}</h2>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>While it is off, agents earn nothing. Switch it on only after the client confirms in writing. One level only: the agent who referred the investor.</p>
          <button className="btn btn-gold" style={{ width: 'fit-content' }} onClick={toggle}>{st.data?.enabled ? 'Switch off' : 'Switch on'}</button>
        </section>
        <section className="panel">
          <h2>Rate (for all plans)</h2>
          {st.data?.rules.map((r) => <div key={r.id} style={{ fontSize: 14, padding: '4px 0' }}>{r.ratePercent}% from {r.startsOn}{r.endsOn ? ` to ${r.endsOn}` : ''}</div>)}
          <form className="dform" onSubmit={(e) => { e.preventDefault(); void run(() => post('/admin/commission/rules', rule), 'Rate saved.'); }}>
            <label>New rate (% of the amount invested)<input inputMode="decimal" value={rule.ratePercent} onChange={(e) => setRule({ ...rule, ratePercent: e.target.value.replace(/[^0-9.]/g, '') })} required /></label>
            <label>Starts on<input type="date" value={rule.startsOn} onChange={(e) => setRule({ ...rule, startsOn: e.target.value })} required /></label>
            <label>Reason<input value={rule.reason} onChange={(e) => setRule({ ...rule, reason: e.target.value })} minLength={5} required /></label>
            <button className="btn">Save rate</button>
          </form>
        </section>
      </div>
      <section className="panel">
        <h2>Commissions</h2>
        {l.data?.length === 0 ? <Empty>Nothing yet.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Date</th><th>Agent</th><th>Investor</th><th>Invested</th><th>Rate</th><th>Amount</th><th>Status</th><th /></tr></thead><tbody>
            {l.data?.map((c) => (
              <tr key={c.id}><td>{niceDate(c.createdAt)}</td><td>{c.agent}</td><td>{c.investor}</td><td>{rm(c.invested)}</td><td>{c.ratePercent}%</td><td><b>{rm(c.amount)}</b></td><td><Pill text={c.status} />{c.paymentReference ? <div style={{ fontSize: 12 }}>{c.paymentReference}</div> : null}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {c.status === 'PENDING' ? <button className="btn btn-gold" style={{ padding: '5px 10px' }} onClick={() => run(() => post(`/admin/commissions/${c.id}/approve`), 'Approved.')}>Approve</button> : null}
                  {c.status === 'APPROVED' ? <button className="btn btn-gold" style={{ padding: '5px 10px' }} onClick={() => pay(c)}>Mark paid</button> : null}{' '}
                  {c.status === 'PENDING' || c.status === 'APPROVED' ? <button className="btn" style={{ padding: '5px 10px' }} onClick={() => { const reason = prompt('Why is this commission cancelled?'); if (reason) void run(() => post(`/admin/commissions/${c.id}/reverse`, { reason }), 'Cancelled.'); }}>Cancel</button> : null}
                </td></tr>
            ))}
          </tbody></table></div>
        )}
      </section>
    </DashboardShell>
  );
}
