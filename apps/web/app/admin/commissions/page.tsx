'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pill, Spinner } from '@/components/dash/ui';
import { download, niceDate, post, rm, upload } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type C = { id: string; type: 'DIRECT' | 'REFERRAL'; agent: string; referredBy: string | null; sourceAgent: string | null; investment: string; investmentId: string; plan: string; investor: string; invested: string; ratePercent: string; fixedAmount: string | null; amount: string; status: string; paymentReference: string | null; paidAt: string | null; reversalReason: string | null; createdAt: string };
type Plan = { id: string; name: string };
type Rule = { id: string; type: 'DIRECT' | 'REFERRAL'; planId: string | null; planName: string | null; ratePercent: string; fixedAmount: string | null; minInvestment: string | null; startsOn: string; endsOn: string | null };
type Rec = { id: string; status: 'OPEN' | 'RECOVERED' | 'WAIVED'; amount: string; reason: string; createdAt: string; resolvedAt: string | null; resolutionNote: string | null; recoveryReference: string | null; agent: string; agentEmail: string; agentPhone: string; type: string; investmentId: string; investment: string; investor: string; plan: string; invested: string; ratePercent: string; fixedAmount: string | null; paymentReference: string | null; paidAt: string | null };
type St = { maxRatePercent: string; enabled: boolean; rules: Rule[] };

export default function AdminCommissions() {
  const [flt, setFlt] = useState({ type: '', status: '', search: '', from: '', to: '' });
  const qs = new URLSearchParams(Object.entries(flt).filter(([, v]) => v)).toString();
  const l = useLoad<C[]>(`/admin/commissions${qs ? `?${qs}` : ''}`);
  const plans = useLoad<Plan[]>('/admin/plans');
  const recs = useLoad<Rec[]>('/admin/commission-recoveries');
  const st = useLoad<St>('/admin/commission');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [rule, setRule] = useState({ type: 'DIRECT', mode: 'PERCENT', value: '', minInvestment: '', planId: '', startsOn: new Date().toISOString().slice(0, 10), reason: '' });
  const saveRule = () => run(() => post('/admin/commission/rules', { type: rule.type, ...(rule.mode === 'PERCENT' ? { ratePercent: rule.value } : { fixedAmount: rule.value }), minInvestment: rule.minInvestment || undefined, planId: rule.planId || undefined, startsOn: rule.startsOn, reason: rule.reason }), 'Rule saved.');
  const endRule = (r: Rule) => { const reason = prompt('Why does this rule end today? Commission already earned keeps its rate.'); if (reason) void run(() => post(`/admin/commission/rules/${r.id}/end`, { reason }), 'Rule ended.'); };
  const label = (r: { ratePercent: string; fixedAmount: string | null }) => (r.fixedAmount ? `${rm(r.fixedAmount)} fixed` : `${r.ratePercent}%`);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setOk(null); try { await fn(); setOk(done); await Promise.all([l.reload(), st.reload(), recs.reload()]); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); } };

  async function pay(c: C) {
    const ref = prompt('Bank transfer reference for this payment:'); if (!ref) return;
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*,application/pdf';
    input.onchange = () => { const f = input.files?.[0]; if (f) void run(async () => { const up = await upload<{ key: string }>('/admin/proofs', f); await post(`/admin/commissions/${c.id}/pay`, { proofKey: up.key, paymentReference: ref }); }, 'Marked as paid.'); };
    input.click();
  }
  async function setMax() {
    const v = prompt(`Highest percentage a rule may use (now ${st.data?.maxRatePercent}%). This only guards against typing mistakes:`); if (!v) return;
    const reason = prompt('Why is it being changed?'); if (!reason) return;
    await run(() => post('/admin/commission/max-rate', { maxRatePercent: v, reason }), 'Saved.');
  }
  function recovered(r: Rec) {
    const ref = prompt('Reference of the transfer that brought the money back:'); if (!ref) return;
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*,application/pdf';
    input.onchange = () => { const f = input.files?.[0]; if (f) void run(async () => { const up = await upload<{ key: string }>('/admin/proofs', f); await post(`/admin/commission-recoveries/${r.id}/recovered`, { proofKey: up.key, reference: ref }); }, 'Marked as recovered.'); };
    input.click();
  }
  function waive(r: Rec) { const reason = prompt('Why is the money not being taken back? This is recorded.'); if (reason) void run(() => post(`/admin/commission-recoveries/${r.id}/waive`, { reason }), 'Recorded.'); }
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
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>While it is off, agents earn nothing. Switch it on only after the client confirms in writing. Two kinds: direct (the agent who brought the investor) and referral (the agent who recruited that agent, one level only). Each has its own rules.</p>
          <button className="btn btn-gold" style={{ width: 'fit-content' }} onClick={toggle}>{st.data?.enabled ? 'Switch off' : 'Switch on'}</button>
        </section>
        <section className="panel">
          <h2>Commission rules</h2>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>Highest percentage allowed in a rule: <b>{st.data?.maxRatePercent}%</b> <button className="btn" style={{ padding: '2px 8px' }} onClick={() => void setMax()}>Change</button></p>
          {st.data?.rules.map((r) => <div key={r.id} style={{ fontSize: 14, padding: '4px 0' }}><b>{r.type === 'REFERRAL' ? 'Referral' : 'Direct'}</b> · {label(r)} · {r.planName ?? 'all plans'}{r.minInvestment ? ` · from ${rm(r.minInvestment)}` : ''} · from {r.startsOn}{r.endsOn ? ` to ${r.endsOn}` : ''}{!r.endsOn || r.endsOn >= new Date().toISOString().slice(0, 10) ? <> <button className="btn" style={{ padding: '2px 8px' }} onClick={() => endRule(r)}>End</button></> : null}</div>)}
          <form className="dform" onSubmit={(e) => { e.preventDefault(); void saveRule(); }}>
            <label>Commission for<select value={rule.type} onChange={(e) => setRule({ ...rule, type: e.target.value })}><option value="DIRECT">Direct: the agent who brought the investor</option><option value="REFERRAL">Referral: the agent who recruited that agent</option></select></label>
            <label>How it is worked out<select value={rule.mode} onChange={(e) => setRule({ ...rule, mode: e.target.value })}><option value="PERCENT">Percentage of the amount invested</option><option value="FIXED">Fixed amount (RM) per investment</option></select></label>
            <label>{rule.mode === 'PERCENT' ? 'Percentage (%)' : 'Amount (RM)'}<input inputMode="decimal" value={rule.value} onChange={(e) => setRule({ ...rule, value: e.target.value.replace(/[^0-9.]/g, '') })} required /></label>
            <label>Smallest investment that earns it (RM, optional)<input inputMode="decimal" value={rule.minInvestment} onChange={(e) => setRule({ ...rule, minInvestment: e.target.value.replace(/[^0-9.]/g, '') })} /></label>
            <label>Plan<select value={rule.planId} onChange={(e) => setRule({ ...rule, planId: e.target.value })}><option value="">All plans</option>{plans.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label>Starts on<input type="date" value={rule.startsOn} onChange={(e) => setRule({ ...rule, startsOn: e.target.value })} required /></label>
            <label>Reason<input value={rule.reason} onChange={(e) => setRule({ ...rule, reason: e.target.value })} minLength={5} required /></label>
            <button className="btn">Save rule</button>
          </form>
        </section>
      </div>
      {recs.data && recs.data.length > 0 ? (
        <section className="panel" style={{ marginBottom: 18, borderColor: recs.data.some((r) => r.status === 'OPEN') ? 'var(--danger, #c0392b)' : undefined }}>
          <h2>Paid commission to recover ({recs.data.filter((r) => r.status === 'OPEN').length} open, RM {recs.data.filter((r) => r.status === 'OPEN').reduce((t, r) => t + Number(r.amount), 0).toFixed(2)} to take back)</h2>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>These commissions were already paid when their investment was reversed. The money has left the bank, so it is followed up here by hand.</p>
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Status</th><th>Agent</th><th>Investment</th><th>Commission paid</th><th>To recover</th><th>Why</th><th /></tr></thead><tbody>
            {recs.data.map((r) => (
              <tr key={r.id}><td><Pill text={r.status} />{r.resolvedAt ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>{niceDate(r.resolvedAt)}</div> : null}</td>
                <td><b>{r.agent}</b><div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.agentEmail} · {r.agentPhone}</div></td>
                <td>{r.investment}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.investor} · {r.plan} · {rm(r.invested)}</div></td>
                <td>{r.type === 'REFERRAL' ? 'Referral' : 'Direct'} · {r.fixedAmount ? `${rm(r.fixedAmount)} fixed` : `${r.ratePercent}%`}<div style={{ fontSize: 12, color: 'var(--muted)' }}>Paid {r.paidAt ? niceDate(r.paidAt) : ''} · ref {r.paymentReference ?? '—'}</div></td>
                <td><b>{rm(r.amount)}</b></td>
                <td>{r.reason}{r.resolutionNote ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.resolutionNote}</div> : null}{r.recoveryReference ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>Money back, ref {r.recoveryReference}</div> : null}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{r.status === 'OPEN' ? <><button className="btn btn-gold" style={{ padding: '5px 10px' }} onClick={() => recovered(r)}>Money received</button> <button className="btn" style={{ padding: '5px 10px' }} onClick={() => waive(r)}>Do not recover</button></> : null}</td></tr>
            ))}
          </tbody></table></div>
        </section>
      ) : null}
      <section className="panel">
        <h2>Commissions</h2>
        <div className="toolbar">
          <select value={flt.type} onChange={(e) => setFlt({ ...flt, type: e.target.value })} aria-label="Type"><option value="">All types</option><option value="DIRECT">Direct</option><option value="REFERRAL">Referral</option></select>
          <select value={flt.status} onChange={(e) => setFlt({ ...flt, status: e.target.value })} aria-label="Status"><option value="">All statuses</option><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="PAID">Paid</option><option value="REVERSED">Reversed</option></select>
          <input type="date" value={flt.from} onChange={(e) => setFlt({ ...flt, from: e.target.value })} aria-label="From" /><input type="date" value={flt.to} onChange={(e) => setFlt({ ...flt, to: e.target.value })} aria-label="To" />
          <input placeholder="Search agent, customer, reference" value={flt.search} onChange={(e) => setFlt({ ...flt, search: e.target.value })} />
          <button className="btn" onClick={() => void download(`/admin/commissions/export.csv${qs ? `?${qs}` : ''}`, 'commissions.csv').catch((e) => setError(e instanceof Error ? e.message : 'Could not export.'))}>Export CSV</button>
        </div>
        {l.data?.length === 0 ? <Empty>Nothing yet.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Date</th><th>Type</th><th>Agent</th><th>Investor</th><th>Plan</th><th>Invested</th><th>Rate</th><th>Amount</th><th>Status</th><th /></tr></thead><tbody>
            {l.data?.map((c) => (
              <tr key={c.id}><td>{niceDate(c.createdAt)}</td><td>{c.type === 'REFERRAL' ? 'Referral' : 'Direct'}</td><td>{c.agent}{c.type === 'DIRECT' && c.referredBy ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>recruited by {c.referredBy}</div> : null}{c.type === 'REFERRAL' && c.sourceAgent ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>from {c.sourceAgent}</div> : null}</td><td>{c.investor}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{c.investment}</div></td><td>{c.plan}</td><td>{rm(c.invested)}</td><td>{label(c)}</td><td><b>{rm(c.amount)}</b></td><td><Pill text={c.status} />{c.paymentReference ? <div style={{ fontSize: 12 }}>{c.paymentReference}</div> : null}</td>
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
