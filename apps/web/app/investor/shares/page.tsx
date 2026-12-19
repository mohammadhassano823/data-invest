'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, KycBanner, Note, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, post, rm } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Cls = { id: string; name: string; rights: string; pricePerShare: string; availableQuantity: number; minQuantity: number; maxPerInvestor: number | null };
type Ord = { id: string; reference: string; shareClass: string; quantity: number; total: string; status: string; reason: string | null; createdAt: string };
type Hold = { holdings: { shareClass: string; quantity: number; pricePerShare: string; value: string }[]; certificates: { certificateNo: string; shareClass: string; quantity: number; pricePerShare: string; issuedOn: string }[] };

export default function Shares() {
  const { me } = useAuth();
  const st = useLoad<{ enabled: boolean; terms: string }>('/investor/shares/status');
  const cls = useLoad<Cls[]>(st.data?.enabled ? '/investor/shares/classes' : null);
  const ord = useLoad<Ord[]>('/investor/share-orders');
  const hold = useLoad<Hold>('/investor/shareholdings');
  const divs = useLoad<{ shareClass: string; quantity: number; amount: string; paid: boolean; paymentDate: string }[]>('/investor/dividends');
  const [pick, setPick] = useState<Cls | null>(null);
  const [qty, setQty] = useState('');
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setOk(null); try { await fn(); setOk(done); await Promise.all([ord.reload(), hold.reload(), cls.reload()]); } catch (e) { setError(e instanceof Error ? e.message : 'Could not send.'); } };
  const total = pick && Number(qty) > 0 ? Number(pick.pricePerShare) * Number(qty) : 0;

  return (
    <DashboardShell title="Shares" role="INVESTOR" nav={investorNav}>
      <KycBanner status={me?.investor?.kycStatus} />
      <Err>{error ?? st.error}</Err><Note>{ok}</Note>{st.busy && !st.data ? <Spinner /> : null}
      {st.data && !st.data.enabled ? <section className="panel"><Empty>Share ownership is not open at the moment.</Empty></section> : null}
      {st.data?.enabled ? (
        <div className="grid-2">
          <section className="panel page-stack">
            <h2>Available share classes</h2>
            {cls.data?.length === 0 ? <Empty>No shares are on offer now.</Empty> : cls.data?.map((c) => (
              <div key={c.id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0' }}>
                <b>{c.name}</b> · {rm(c.pricePerShare)} per share<div style={{ fontSize: 13, color: 'var(--muted)' }}>{c.rights}<br />{c.availableQuantity} left · minimum {c.minQuantity}{c.maxPerInvestor ? ` · up to ${c.maxPerInvestor} each` : ''}</div>
                <button className="btn" style={{ marginTop: 6 }} onClick={() => { setPick(c); setQty(String(c.minQuantity)); }}>Buy</button>
              </div>
            ))}
            {pick ? (
              <form className="dform" onSubmit={(e) => { e.preventDefault(); void run(async () => { await post('/investor/share-orders', { categoryId: pick.id, quantity: Number(qty), acceptTerms: agree }, true); setPick(null); setAgree(false); }, 'Order sent. The money is held in your wallet until an admin approves it.'); }}>
                <b>{pick.name}</b>
                <label>How many shares<input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} required /></label>
                <p>Total: <b>{rm(total.toFixed(2))}</b> from your wallet</p>
                <div style={{ maxHeight: 120, overflow: 'auto', fontSize: 12, padding: 8, background: '#f8fafc', borderRadius: 8 }}>{st.data.terms}</div>
                <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I have read and accept the share terms. Shares are not a guaranteed return.</label>
                <button className="btn btn-gold" disabled={!agree}>Send order</button>
              </form>
            ) : null}
          </section>
          <section className="panel">
            <h2>My orders</h2>
            {ord.data?.length === 0 ? <Empty>No orders.</Empty> : ord.data?.map((o) => (
              <div key={o.id} style={{ borderTop: '1px solid var(--line)', padding: '8px 0' }}>
                <b>{o.quantity} × {o.shareClass}</b> <Pill text={o.status} /> <span style={{ color: 'var(--muted)', fontSize: 12 }}>{o.reference} · {rm(o.total)} · {niceDate(o.createdAt)}</span>
                {o.reason ? <div className="lossc" style={{ fontSize: 13 }}>{o.reason}</div> : null}
                {['PENDING', 'UNDER_REVIEW'].includes(o.status) ? <div><button className="btn" style={{ padding: '3px 10px' }} onClick={() => run(() => post(`/investor/share-orders/${o.id}/cancel`), 'Cancelled. The money is back in your wallet.')}>Cancel</button></div> : null}
              </div>
            ))}
          </section>
        </div>
      ) : null}
      {hold.data && (hold.data.holdings.length > 0 || hold.data.certificates.length > 0) ? (
        <section className="panel" style={{ marginTop: 18 }}>
          <h2>My shares</h2>
          {hold.data.holdings.map((h) => <div key={h.shareClass} style={{ padding: '6px 0' }}><b>{h.quantity}</b> × {h.shareClass} · {rm(h.pricePerShare)} each · worth {rm(h.value)}</div>)}
          <h3 style={{ marginTop: 12 }}>Certificates</h3>
          {hold.data.certificates.map((c) => <div key={c.certificateNo} style={{ fontSize: 13, color: 'var(--muted)' }}>{c.certificateNo} · {c.quantity} × {c.shareClass} · issued {niceDate(c.issuedOn)}</div>)}
        </section>
      ) : null}
      {divs.data && divs.data.length > 0 ? (
        <section className="panel" style={{ marginTop: 18 }}>
          <h2>Dividends</h2>
          {divs.data.map((d, i) => <div key={i} style={{ borderTop: '1px solid var(--line)', padding: '6px 0' }}><b className="gain">{rm(d.amount)}</b> · {d.quantity} × {d.shareClass} · {niceDate(d.paymentDate)} <Pill text={d.paid ? 'PAID' : 'DECLARED'} /></div>)}
        </section>
      ) : null}
    </DashboardShell>
  );
}
