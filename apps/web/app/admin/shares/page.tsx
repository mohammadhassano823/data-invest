'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pill, Spinner } from '@/components/dash/ui';
import { api, niceDate, post, rm } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Cls = { id: string; name: string; rights: string; pricePerShare: string; authorizedQuantity: number; issuedQuantity: number; pendingQuantity: number; availableQuantity: number; minQuantity: number; maxPerInvestor: number | null; active: boolean };
type Ord = { id: string; reference: string; investorName: string; kycStatus: string; shareClass: string; quantity: number; total: string; status: string; createdAt: string };
const blank = { name: '', rights: '', pricePerShare: '', authorizedQuantity: '', minQuantity: '1', maxPerInvestor: '', active: true };

export default function AdminShares() {
  const st = useLoad<{ enabled: boolean }>('/admin/shares/status');
  const cls = useLoad<Cls[]>('/admin/share-classes');
  const ord = useLoad<Ord[]>('/admin/share-orders?status=UNDER_REVIEW');
  const reg = useLoad<{ certificateNo: string; shareClass: string; holder: string; quantity: number; pricePerShare: string; date: string }[]>('/admin/share-register');
  const divs = useLoad<{ id: string; shareClass: string; amountPerShare: string; total: string; holders: number; receipt: string; recordDate: string; paymentDate: string; status: string }[]>('/admin/dividends');
  const receipts = useLoad<{ id: string; reference: string; description: string; remaining: string }[]>('/admin/profit-receipts');
  const [dv, setDv] = useState({ categoryId: '', amountPerShare: '', recordDate: new Date().toISOString().slice(0, 10), paymentDate: new Date().toISOString().slice(0, 10), receiptId: '' });
  const holders = useLoad<{ holder: string; shareClass: string; quantity: number; percentOfIssued: number }[]>('/admin/shareholders');
  const [f, setF] = useState(blank);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setOk(null); try { await fn(); setOk(done); await Promise.all([st.reload(), cls.reload(), ord.reload(), reg.reload(), holders.reload(), divs.reload(), receipts.reload()]); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); } };
  const body = () => ({ name: f.name, rights: f.rights, pricePerShare: f.pricePerShare, authorizedQuantity: Number(f.authorizedQuantity), minQuantity: Number(f.minQuantity), maxPerInvestor: f.maxPerInvestor ? Number(f.maxPerInvestor) : undefined, active: f.active });

  return (
    <DashboardShell title="Shares" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? st.error}</Err><Note>{ok}</Note>{st.busy && !st.data ? <Spinner /> : null}
      <section className="panel" style={{ marginBottom: 18 }}>
        <h2>Share ownership is {st.data?.enabled ? 'OPEN' : 'CLOSED'}</h2>
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>Keep it closed until the client confirms the share model in writing and the lawyer approves the share terms.</p>
        <button className="btn btn-gold" onClick={() => { const reason = prompt(st.data?.enabled ? 'Why are shares being closed?' : 'Who confirmed this and when?'); if (reason) void run(() => post('/admin/shares/switch', { enabled: !st.data?.enabled, reason }), 'Saved.'); }}>{st.data?.enabled ? 'Close shares' : 'Open shares'}</button>
      </section>
      <section className="panel" style={{ marginBottom: 18 }}>
        <h2>Orders waiting for approval</h2>
        {ord.data?.length === 0 ? <Empty>None.</Empty> : ord.data?.map((o) => (
          <div key={o.id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
            <div><b>{o.quantity} × {o.shareClass}</b> · {rm(o.total)} <Pill text={o.kycStatus} /><div style={{ fontSize: 13, color: 'var(--muted)' }}>{o.investorName} · {o.reference} · {niceDate(o.createdAt)}</div></div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-gold" onClick={() => run(() => post(`/admin/share-orders/${o.id}/approve`), 'Approved. The certificate was issued.')}>Approve</button>
              <button className="btn" onClick={() => { const note = prompt('Why is it rejected? The investor will read this.'); if (note) void run(() => post(`/admin/share-orders/${o.id}/reject`, { note }), 'Rejected. The money is back in the wallet.'); }}>Reject</button>
            </div>
          </div>
        ))}
      </section>
      <section className="panel page-stack" style={{ marginBottom: 18 }}>
        <h2>Dividends</h2>
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>A dividend is paid only out of real profit that was recorded with proof. Each holder gets the amount per share times the shares they hold now.</p>
        {divs.data?.map((d) => (
          <div key={d.id} style={{ borderTop: '1px solid var(--line)', padding: '8px 0', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
            <div><b>{rm(d.total)}</b> · {d.shareClass} · {d.amountPerShare} per share · {d.holders} holders <Pill text={d.status} /><div style={{ fontSize: 12, color: 'var(--muted)' }}>From {d.receipt} · record date {d.recordDate} · payment {d.paymentDate}</div></div>
            {d.status === 'DECLARED' ? <button className="btn btn-gold" onClick={() => { if (confirm('Pay this dividend to every holder now?')) void run(() => post(`/admin/dividends/${d.id}/pay`), 'Dividend paid to the wallets.'); }}>Pay</button> : null}
          </div>
        ))}
        <form className="dform" style={{ maxWidth: 520 }} onSubmit={(e) => { e.preventDefault(); void run(() => post('/admin/dividends', { ...dv, categoryId: dv.categoryId || cls.data?.[0]?.id }), 'Dividend declared. Check it and press Pay.'); }}>
          <label>Share class<select value={dv.categoryId} onChange={(e) => setDv({ ...dv, categoryId: e.target.value })}>{cls.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Amount per share (RM, up to 4 decimals)<input inputMode="decimal" value={dv.amountPerShare} onChange={(e) => setDv({ ...dv, amountPerShare: e.target.value.replace(/[^0-9.]/g, '') })} required /></label>
          <label>Paid from this profit receipt<select value={dv.receiptId} onChange={(e) => setDv({ ...dv, receiptId: e.target.value })} required><option value="">Choose…</option>{receipts.data?.filter((r) => Number(r.remaining) > 0).map((r) => <option key={r.id} value={r.id}>{r.reference} – {rm(r.remaining)} left – {r.description}</option>)}</select></label>
          <label>Record date<input type="date" value={dv.recordDate} onChange={(e) => setDv({ ...dv, recordDate: e.target.value })} required /></label>
          <label>Payment date<input type="date" value={dv.paymentDate} onChange={(e) => setDv({ ...dv, paymentDate: e.target.value })} required /></label>
          <button className="btn">Declare dividend</button>
        </form>
      </section>
      <div className="grid-2">
        <section className="panel page-stack">
          <h2>Share classes</h2>
          {cls.data?.map((c) => (
            <div key={c.id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0' }}>
              <b>{c.name}</b> <Pill text={c.active ? 'OPEN' : 'CLOSED'} /> · {rm(c.pricePerShare)}
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>Authorised {c.authorizedQuantity} · issued {c.issuedQuantity} · waiting {c.pendingQuantity} · free {c.availableQuantity}</div>
              <button className="btn" style={{ padding: '3px 10px' }} onClick={() => { const price = prompt('New price per share (RM):', c.pricePerShare); if (!price) return; const reason = prompt('Why does the price change?'); if (reason) void run(() => post(`/admin/share-classes/${c.id}/price`, { price, reason }), 'Price changed.'); }}>Change price</button>{' '}
              <button className="btn" style={{ padding: '3px 10px' }} onClick={() => run(() => api('PUT', `/admin/share-classes/${c.id}`, { name: c.name, rights: c.rights, pricePerShare: c.pricePerShare, authorizedQuantity: c.authorizedQuantity, minQuantity: c.minQuantity, maxPerInvestor: c.maxPerInvestor ?? undefined, active: !c.active }), 'Saved.')}>{c.active ? 'Close' : 'Open'}</button>
            </div>
          ))}
          <form className="dform" onSubmit={(e) => { e.preventDefault(); void run(async () => { await post('/admin/share-classes', body()); setF(blank); }, 'Share class created.'); }}>
            <b>New share class</b>
            <label>Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></label>
            <label>Rights of this class (voting, dividends…)<input value={f.rights} onChange={(e) => setF({ ...f, rights: e.target.value })} minLength={10} required /></label>
            <label>Price per share (RM)<input inputMode="decimal" value={f.pricePerShare} onChange={(e) => setF({ ...f, pricePerShare: e.target.value.replace(/[^0-9.]/g, '') })} required /></label>
            <label>Number of shares authorised<input inputMode="numeric" value={f.authorizedQuantity} onChange={(e) => setF({ ...f, authorizedQuantity: e.target.value.replace(/\D/g, '') })} required /></label>
            <label>Smallest order<input inputMode="numeric" value={f.minQuantity} onChange={(e) => setF({ ...f, minQuantity: e.target.value.replace(/\D/g, '') })} required /></label>
            <label>Most one investor can hold (optional)<input inputMode="numeric" value={f.maxPerInvestor} onChange={(e) => setF({ ...f, maxPerInvestor: e.target.value.replace(/\D/g, '') })} /></label>
            <button className="btn btn-gold">Create</button>
          </form>
        </section>
        <section className="panel">
          <h2>Who owns what</h2>
          {holders.data?.length === 0 ? <Empty>No shares issued yet.</Empty> : holders.data?.map((h, i) => <div key={i} style={{ borderTop: '1px solid var(--line)', padding: '6px 0', fontSize: 14 }}><b>{h.holder}</b> · {h.quantity} × {h.shareClass} ({h.percentOfIssued}%)</div>)}
          <h3 style={{ marginTop: 16 }}>Share register</h3>
          {reg.data?.map((r) => <div key={r.certificateNo} style={{ borderTop: '1px solid var(--line)', padding: '6px 0', fontSize: 13, color: 'var(--muted)' }}>{r.certificateNo} · {r.holder} · {r.quantity} × {r.shareClass} @ {rm(r.pricePerShare)} · {r.date}</div>)}
        </section>
      </div>
    </DashboardShell>
  );
}
