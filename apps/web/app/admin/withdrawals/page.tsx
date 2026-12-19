'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, post, rm, upload } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type W = { id: string; reference: string; investorName: string; amount: string; fee: string; netAmount: string; status: string; bank?: string; createdAt: string };
type D = W & { payTo: { bankName: string; holderName: string; accountNumber: string } };

export default function AdminWithdrawals() {
  const l = useLoad<W[]>('/admin/withdrawals');
  const [open, setOpen] = useState<D | null>(null);
  const [pay, setPay] = useState({ paymentReference: '', paymentDate: new Date().toISOString().slice(0, 10), file: null as File | null });
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setOk(null); try { await fn(); setOk(done); setOpen(null); await l.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); } };
  async function show(id: string) { try { setOpen(await (await import('@/lib/api')).get<D>(`/admin/withdrawals/${id}`)); } catch (e) { setError(e instanceof Error ? e.message : 'Could not open.'); } }
  const note = (q: string) => prompt(q) ?? '';

  return (
    <DashboardShell title="Withdrawals" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? l.error}</Err><Note>{ok}</Note>{l.busy && !l.data ? <Spinner /> : null}
      <div className="grid-2">
        <section className="panel">
          <h2>Open requests</h2>
          {l.data?.length === 0 ? <Empty>No open withdrawals.</Empty> : l.data?.map((w) => (
            <div key={w.id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <div><b>{rm(w.amount)}</b> <Pill text={w.status} /><div style={{ fontSize: 13, color: 'var(--muted)' }}>{w.investorName} · {w.reference} · {niceDate(w.createdAt)}<br />{w.bank}</div></div>
              <button className="btn" onClick={() => show(w.id)}>Open</button>
            </div>
          ))}
        </section>
        <section className="panel page-stack">
          {!open ? <Empty>Choose a request.</Empty> : (
            <>
              <h2>{open.reference} <Pill text={open.status} /></h2>
              <div className="kv">
                <div><span>Investor</span><b>{open.investorName}</b></div><div><span>Amount</span><b>{rm(open.amount)}</b></div><div><span>Fee</span><b>{rm(open.fee)}</b></div><div><span>Pay this much</span><b>{rm(open.netAmount)}</b></div>
                <div><span>Bank</span><b>{open.payTo.bankName}</b></div><div><span>Account holder</span><b>{open.payTo.holderName}</b></div><div><span>Account number</span><b style={{ fontFamily: 'monospace' }}>{open.payTo.accountNumber}</b></div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {['PENDING', 'UNDER_REVIEW'].includes(open.status) ? <button className="btn btn-gold" onClick={() => run(() => post(`/admin/withdrawals/${open.id}/approve`), 'Approved.')}>Approve</button> : null}
                {open.status === 'APPROVED' ? <button className="btn" onClick={() => run(() => post(`/admin/withdrawals/${open.id}/processing`), 'Marked as processing.')}>Start processing</button> : null}
                {['PENDING', 'UNDER_REVIEW', 'APPROVED'].includes(open.status) ? <button className="btn" onClick={() => { const n = note('Why is this rejected? The investor will read it.'); if (n) void run(() => post(`/admin/withdrawals/${open.id}/reject`, { note: n }), 'Rejected. The money is back in the wallet.'); }}>Reject</button> : null}
                {open.status === 'PROCESSING' ? <button className="btn" onClick={() => { const n = note('What went wrong with the bank transfer?'); if (n) void run(() => post(`/admin/withdrawals/${open.id}/fail`, { note: n }), 'Marked as failed. The money is back in the wallet.'); }}>Transfer failed</button> : null}
              </div>
              {['APPROVED', 'PROCESSING'].includes(open.status) ? (
                <form className="dform" onSubmit={(e) => { e.preventDefault(); void run(async () => { if (!pay.file) throw new Error('Please add the proof of the bank transfer.'); const up = await upload<{ key: string }>('/admin/withdrawal-proofs', pay.file); await post(`/admin/withdrawals/${open.id}/paid`, { paymentReference: pay.paymentReference, paymentDate: pay.paymentDate, proofKey: up.key }); }, 'Marked as paid.'); }}>
                  <b>After you send the money</b>
                  <label>Bank reference<input value={pay.paymentReference} onChange={(e) => setPay({ ...pay, paymentReference: e.target.value })} required /></label>
                  <label>Date sent<input type="date" value={pay.paymentDate} onChange={(e) => setPay({ ...pay, paymentDate: e.target.value })} required /></label>
                  <label>Proof (receipt or statement)<input type="file" accept="image/*,application/pdf" onChange={(e) => setPay({ ...pay, file: e.target.files?.[0] ?? null })} required /></label>
                  <button className="btn btn-gold">Mark as paid</button>
                  <small style={{ color: 'var(--muted)' }}>If you approved this request and another admin exists, the other admin must do this step.</small>
                </form>
              ) : null}
            </>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
