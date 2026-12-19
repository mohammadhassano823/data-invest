'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pager, Pill, Spinner, usePaged } from '@/components/dash/ui';
import { niceDate, post, rm, upload } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type W = { id: string; reference: string; investorName: string; amount: string; fee: string; netAmount: string; status: string; bank?: string; createdAt: string };
type Review = { availableBalance: string; reservedBalance: string; kycApproved: boolean; kycName: string | null; nameMatchesBank: boolean | null; bankStatus: string; bankUsedByOtherInvestors: number; totalDeposited: string; recent: { reference: string; amount: string; status: string; createdAt: string }[] };
type D = W & { payTo: { bankName: string; holderName: string; accountNumber: string }; review: Review; history: { fromStatus: string | null; toStatus: string; createdAt: string }[] };
const TABS: [string, string][] = [['', 'Open'], ['PAID', 'Paid'], ['REJECTED', 'Rejected'], ['FAILED', 'Failed'], ['CANCELLED', 'Cancelled']];
const Flag = ({ ok, good, bad }: { ok: boolean | null; good: string; bad: string }) => <div className={ok === null ? 'alert warn' : ok ? 'alert ok' : 'alert bad'} style={{ margin: '4px 0', padding: '6px 10px', borderRadius: 8, fontSize: 13, background: ok === null ? '#FEF3C7' : ok ? '#D1FADF' : '#FEE4E2' }}>{ok === null ? bad : ok ? '✓ ' + good : '⚠ ' + bad}</div>;

export default function AdminWithdrawals() {
  const [tab, setTab] = useState('');
  const [q, setQ] = useState('');
  const l = useLoad<W[]>(`/admin/withdrawals${tab ? `?status=${tab}` : ''}`);
  const rows = (l.data ?? []).filter((w) => !q || `${w.investorName} ${w.reference}`.toLowerCase().includes(q.toLowerCase()));
  const pg = usePaged(rows);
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
          <div className="toolbar">{TABS.map(([k, n]) => <button key={k} className={`btn ${tab === k ? 'btn-gold' : ''}`} onClick={() => { setTab(k); setOpen(null); }}>{n}</button>)}<input placeholder="Search investor or reference" value={q} onChange={(e) => setQ(e.target.value)} />{q ? <button className="btn" onClick={() => setQ('')}>Clear filters</button> : null}<button className="btn" onClick={() => import('@/lib/api').then((m) => m.download('/admin/report/withdrawals?format=csv', 'withdrawals.csv')).catch((e) => setError(e.message))}>Export</button></div>
          {l.data && rows.length === 0 ? <Empty>Nothing here.</Empty> : pg.slice.map((w) => (
            <div key={w.id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <div><b>{rm(w.amount)}</b> <Pill text={w.status} /><div style={{ fontSize: 13, color: 'var(--muted)' }}>{w.investorName} · {w.reference} · {niceDate(w.createdAt)}<br />{w.bank}</div></div>
              <button className="btn" onClick={() => show(w.id)}>Open</button>
            </div>
          ))}
          <Pager {...pg} />
        </section>
        <section className="panel page-stack">
          {!open ? <Empty>Choose a request.</Empty> : (
            <>
              <h2>{open.reference} <Pill text={open.status} /></h2>
              <div className="kv">
                <div><span>Investor</span><b>{open.investorName}</b></div><div><span>Amount</span><b>{rm(open.amount)}</b></div><div><span>Fee</span><b>{rm(open.fee)}</b></div><div><span>Pay this much</span><b>{rm(open.netAmount)}</b></div>
                <div><span>Bank</span><b>{open.payTo.bankName}</b></div><div><span>Account holder</span><b>{open.payTo.holderName}</b></div><div><span>Account number</span><b style={{ fontFamily: 'monospace' }}>{open.payTo.accountNumber}</b></div>
              </div>
              <div>
                <b>Check before paying</b>
                <div className="kv" style={{ marginTop: 6 }}><div><span>Wallet available now</span><b>{rm(open.review.availableBalance)}</b></div><div><span>Held for requests</span><b>{rm(open.review.reservedBalance)}</b></div><div><span>Total deposited</span><b>{rm(open.review.totalDeposited)}</b></div></div>
                <Flag ok={open.review.kycApproved} good={`Identity approved (${open.review.kycName})`} bad="Identity is NOT approved" />
                <Flag ok={open.review.nameMatchesBank} good="Bank account holder matches the name on the ID" bad={open.review.kycApproved ? `Bank holder "${open.payTo.holderName}" does not match ID name "${open.review.kycName}"` : 'Cannot compare the names'} />
                <Flag ok={open.review.bankStatus === 'VERIFIED'} good="Bank account is verified" bad={`Bank account status: ${open.review.bankStatus}`} />
                <Flag ok={open.review.bankUsedByOtherInvestors === 0} good="This account number is not used by anyone else" bad={`This account number is also used by ${open.review.bankUsedByOtherInvestors} other investor(s)`} />
                {open.review.recent.length ? <><b style={{ display: 'block', marginTop: 8 }}>Earlier requests</b>{open.review.recent.map((r) => <div key={r.reference} style={{ fontSize: 13, color: 'var(--muted)' }}>{r.reference} · {rm(r.amount)} · {r.status.replace('_', ' ')} · {niceDate(r.createdAt)}</div>)}</> : <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>This is the first withdrawal request.</div>}
                {open.history?.length ? <><b style={{ display: 'block', marginTop: 8 }}>This request so far</b>{open.history.map((h, i) => <div key={i} style={{ fontSize: 13, color: 'var(--muted)' }}>{niceDate(h.createdAt)} · {(h.fromStatus ?? 'NEW').replace('_', ' ')} → {h.toStatus.replace('_', ' ')}</div>)}</> : null}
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
                </form>
              ) : null}
            </>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
