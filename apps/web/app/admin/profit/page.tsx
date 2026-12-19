'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, post, rm, upload } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Rc = { id: string; reference: string; source: string; description: string; amount: string; receivedOn: string; allocated: string; remaining: string };
type Rt = { id: string; number: number; dueDate: string; status: string; holdReason: string | null; profit: string; principal: string; allocated: string; profitStillNeeded: string; investmentReference: string; investorName: string; planName: string };
type Cap = { investedPrincipal: string; investorMoneyBank: string; capitalInBusiness: string; returnPool: string; movements: { reference: string; direction: string; amount: string; purpose: string; movedOn: string }[] };

export default function Profit() {
  const rc = useLoad<Rc[]>('/admin/profit-receipts');
  const rt = useLoad<Rt[]>('/admin/returns');
  const cap = useLoad<Cap>('/admin/capital');
  const [f, setF] = useState({ source: 'BUSINESS_ACTIVITY', description: '', amount: '', receivedOn: new Date().toISOString().slice(0, 10), file: null as File | null });
  const [c, setC] = useState({ direction: 'send', amount: '', purpose: '', movedOn: new Date().toISOString().slice(0, 10), file: null as File | null });
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setOk(null); try { await fn(); setOk(done); await Promise.all([rc.reload(), rt.reload(), cap.reload()]); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); } };
  const proof = async (file: File | null) => { if (!file) throw new Error('Please add the proof (bank statement or receipt).'); return (await upload<{ key: string }>('/admin/proofs', file)).key; };
  const open = rc.data?.filter((r) => Number(r.remaining) > 0) ?? [];

  async function allocate(r: Rt) {
    const list = open.map((x, i) => `${i + 1}. ${x.reference} – ${rm(x.remaining)} left – ${x.description}`).join('\n');
    if (!list) { setError('Record a profit receipt first.'); return; }
    const pick = Number(prompt(`Which profit receipt pays this?\n${list}`)); const rec = open[pick - 1]; if (!rec) return;
    const amount = prompt(`How much (RM)? This return still needs ${rm(r.profitStillNeeded)}.`, r.profitStillNeeded); if (!amount) return;
    await run(() => post(`/admin/returns/${r.id}/allocate`, { receiptId: rec.id, amount }), 'Allocated.');
  }
  return (
    <DashboardShell title="Profit & Returns" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? rt.error}</Err><Note>{ok}</Note>{rt.busy && !rt.data ? <Spinner /> : null}
      {cap.data ? (
        <div className="cards c4">
          <div className="kpi t-blue"><div><b>{rm(cap.data.investedPrincipal)}</b><span>Investors' money invested</span></div></div>
          <div className="kpi t-mint"><div><b>{rm(cap.data.investorMoneyBank)}</b><span>In the investor bank account</span></div></div>
          <div className="kpi t-sand"><div><b>{rm(cap.data.capitalInBusiness)}</b><span>Sent to the business</span></div></div>
          <div className="kpi t-sky"><div><b>{rm(cap.data.returnPool)}</b><span>Real profit ready to pay</span></div></div>
        </div>
      ) : null}
      <section className="panel" style={{ margin: '18px 0' }}>
        <h2>Returns due</h2>
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>A return is paid only from real profit that was received and recorded with proof. Link a profit receipt to each due return, then approve and pay.</p>
        {rt.data?.length === 0 ? <Empty>No return is due yet.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Due</th><th>Investor</th><th>Plan</th><th>Profit</th><th>Linked</th><th>Principal</th><th>Status</th><th /></tr></thead><tbody>
            {rt.data?.map((r) => (
              <tr key={r.id}><td>{niceDate(r.dueDate)}</td><td>{r.investorName}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.investmentReference}</div></td><td>{r.planName}</td><td>{rm(r.profit)}</td><td>{rm(r.allocated)}</td><td>{rm(r.principal)}</td><td><Pill text={r.status} />{r.holdReason ? <div style={{ fontSize: 12 }}>{r.holdReason}</div> : null}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {['DUE', 'ON_HOLD'].includes(r.status) ? <button className="btn" style={{ padding: '4px 10px' }} onClick={() => allocate(r)}>Link profit</button> : null}{' '}
                  {r.status === 'DUE' ? <button className="btn" style={{ padding: '4px 10px' }} onClick={() => { const reason = prompt('Why is this put on hold?'); if (reason) void run(() => post(`/admin/returns/${r.id}/hold`, { reason }), 'On hold.'); }}>Hold</button> : null}
                  {r.status === 'REALIZED' ? <button className="btn btn-gold" style={{ padding: '4px 10px' }} onClick={() => run(() => post(`/admin/returns/${r.id}/approve`), 'Approved.')}>Approve</button> : null}
                  {r.status === 'APPROVED' ? <button className="btn btn-gold" style={{ padding: '4px 10px' }} onClick={() => run(() => post(`/admin/returns/${r.id}/pay`), 'Paid to the investor wallet.')}>Pay</button> : null}
                </td></tr>
            ))}
          </tbody></table></div>
        )}
      </section>
      <div className="grid-2">
        <section className="panel page-stack">
          <h2>Record real profit received</h2>
          <form className="dform" onSubmit={(e) => { e.preventDefault(); void run(async () => { await post('/admin/profit-receipts', { source: f.source, description: f.description, amount: f.amount, receivedOn: f.receivedOn, proofKey: await proof(f.file) }, true); setF({ ...f, description: '', amount: '', file: null }); }, 'Profit recorded.'); }}>
            <label>Where did it come from<select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}><option value="BUSINESS_ACTIVITY">Business income</option><option value="OWNER_CONTRIBUTION">Owner's own money (shown as such to investors)</option></select></label>
            <label>What is it for<input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} minLength={5} required /></label>
            <label>Amount (RM)<input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^0-9.]/g, '') })} required /></label>
            <label>Date received<input type="date" value={f.receivedOn} onChange={(e) => setF({ ...f, receivedOn: e.target.value })} required /></label>
            <label>Proof (bank statement)<input type="file" accept="image/*,application/pdf" onChange={(e) => setF({ ...f, file: e.target.files?.[0] ?? null })} required /></label>
            <button className="btn btn-gold">Record</button>
          </form>
          {rc.data?.slice(0, 8).map((r) => <div key={r.id} style={{ borderTop: '1px solid var(--line)', padding: '8px 0', fontSize: 13 }}><b>{rm(r.amount)}</b> · {r.reference} · {r.source === 'OWNER_CONTRIBUTION' ? "owner's money" : 'business'} · {rm(r.remaining)} not yet used<div style={{ color: 'var(--muted)' }}>{r.description} · {niceDate(r.receivedOn)}</div></div>)}
        </section>
        <section className="panel page-stack">
          <h2>Money to and from the business</h2>
          <form className="dform" onSubmit={(e) => { e.preventDefault(); void run(async () => { await post(`/admin/capital/${c.direction}`, { amount: c.amount, purpose: c.purpose, movedOn: c.movedOn, proofKey: c.file ? await proof(c.file) : undefined }, true); setC({ ...c, amount: '', purpose: '', file: null }); }, 'Saved.'); }}>
            <label>What happened<select value={c.direction} onChange={(e) => setC({ ...c, direction: e.target.value })}><option value="send">Sent investor money to the business</option><option value="receive">Business sent principal back</option></select></label>
            <label>Amount (RM)<input inputMode="decimal" value={c.amount} onChange={(e) => setC({ ...c, amount: e.target.value.replace(/[^0-9.]/g, '') })} required /></label>
            <label>Purpose<input value={c.purpose} onChange={(e) => setC({ ...c, purpose: e.target.value })} minLength={5} required /></label>
            <label>Date<input type="date" value={c.movedOn} onChange={(e) => setC({ ...c, movedOn: e.target.value })} required /></label>
            <label>Proof (optional)<input type="file" accept="image/*,application/pdf" onChange={(e) => setC({ ...c, file: e.target.files?.[0] ?? null })} /></label>
            <button className="btn">Save</button>
          </form>
          {cap.data?.movements.slice(0, 8).map((m) => <div key={m.reference} style={{ borderTop: '1px solid var(--line)', padding: '8px 0', fontSize: 13 }}><b>{rm(m.amount)}</b> · {m.direction === 'SEND' || m.direction === 'OUT' ? 'to the business' : 'back from the business'} · {niceDate(m.movedOn)}<div style={{ color: 'var(--muted)' }}>{m.purpose}</div></div>)}
        </section>
      </div>
    </DashboardShell>
  );
}
