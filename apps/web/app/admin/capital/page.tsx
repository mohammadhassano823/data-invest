'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Field, Note, Spinner } from '@/components/dash/ui';
import { niceDate, post, rm, upload } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Cap = { investedPrincipal: string; investorMoneyBank: string; capitalInBusiness: string; returnPool: string; movements: { reference: string; direction: string; amount: string; purpose: string; movedOn: string }[] };

export default function Capital() {
  const cap = useLoad<Cap>('/admin/capital');
  const [c, setC] = useState({ direction: 'send', amount: '', purpose: '', movedOn: new Date().toISOString().slice(0, 10), file: null as File | null });
  const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState<string | null>(null);
  async function go() {
    setErr(null); setOk(null);
    if (!confirm(c.direction === 'send' ? `Record RM ${c.amount} as sent to the business?` : `Record RM ${c.amount} as received back from the business?`)) return;
    try {
      const proofKey = c.file ? (await upload<{ key: string }>('/admin/proofs', c.file)).key : undefined;
      await post(`/admin/capital/${c.direction}`, { amount: c.amount, purpose: c.purpose, movedOn: c.movedOn, proofKey }, true);
      setOk('Recorded.'); setC({ ...c, amount: '', purpose: '', file: null }); await cap.reload();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not record.'); }
  }
  const d = cap.data;
  const outside = d ? Number(d.capitalInBusiness) : 0;
  return (
    <DashboardShell title="Business Capital" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{cap.error ?? err}</Err><Note>{ok}</Note>{cap.busy && !d ? <Spinner /> : null}
      {d ? (
        <>
          <div className="cards c4">
            <div className="kpi t-blue"><div><b>{rm(d.investedPrincipal)}</b><span>Invested principal</span></div></div>
            <div className="kpi t-sand"><div><b>{rm(outside)}</b><span>Sent to the business (still outside)</span></div></div>
            <div className="kpi t-mint"><div><b>{rm(d.investorMoneyBank)}</b><span>Investor money in the bank</span></div></div>
            <div className="kpi t-sky"><div><b>{rm(d.returnPool)}</b><span>Real profit not yet paid</span></div></div>
          </div>
          <div className="grid-2" style={{ marginTop: 16 }}>
            <section className="panel">
              <h2>Record a movement</h2>
              <Field label="Direction" required><select value={c.direction} onChange={(e) => setC({ ...c, direction: e.target.value })}><option value="send">Money sent to the business</option><option value="receive">Money received back</option></select></Field>
              <Field label="Amount (RM)" required><input inputMode="decimal" value={c.amount} onChange={(e) => setC({ ...c, amount: e.target.value.replace(/[^0-9.]/g, '') })} /></Field>
              <Field label="Purpose" required><input value={c.purpose} onChange={(e) => setC({ ...c, purpose: e.target.value })} /></Field>
              <Field label="Date" required><input type="date" value={c.movedOn} onChange={(e) => setC({ ...c, movedOn: e.target.value })} /></Field>
              <Field label="Proof (bank slip or statement)"><input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setC({ ...c, file: e.target.files?.[0] ?? null })} /></Field>
              <button className="btn btn-gold" onClick={go} disabled={!c.amount || c.purpose.length < 5}>{c.direction === 'send' ? 'Record money sent' : 'Record money received'}</button>
              <p style={{ color: 'var(--muted)', fontSize: 13 }}>The business cannot hold more than the invested principal, and principal must come back before it is returned to investors.</p>
            </section>
            <section className="panel">
              <h2>Movements</h2>{d.movements.length === 0 ? <Empty>No movements yet.</Empty> : null}
              <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Date</th><th>Reference</th><th>Direction</th><th>Amount</th><th>Purpose</th></tr></thead><tbody>
                {d.movements.map((m) => <tr key={m.reference}><td>{niceDate(m.movedOn)}</td><td>{m.reference}</td><td>{m.direction.replace(/_/g, ' ')}</td><td>{rm(m.amount)}</td><td>{m.purpose}</td></tr>)}
              </tbody></table></div>
            </section>
          </div>
        </>
      ) : null}
    </DashboardShell>
  );
}
