'use client';
import { useEffect, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, KycBanner, Note, Pill, Spinner } from '@/components/dash/ui';
import { post, upload, niceDate, rm } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Method = { id: string; name: string; bankName: string; accountName: string; accountNumber: string; instructions: string; minAmount: string; maxAmount: string };
type Dep = { id: string; reference: string; amount: string; status: string; method: Omit<Method, 'id' | 'minAmount' | 'maxAmount'>; transferNote: string; decisionNote: string | null; createdAt: string };

export default function Deposit() {
  const { me } = useAuth();
  const methods = useLoad<Method[]>('/investor/payment-methods');
  const deps = useLoad<Dep[]>('/investor/deposits');
  const [methodId, setMethodId] = useState('');
  const [amount, setAmount] = useState('');
  useEffect(() => { const v = new URLSearchParams(window.location.search).get('amount') ?? ''; if (/^\d+(\.\d{1,2})?$/.test(v)) setAmount(v); }, []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bankRef, setBankRef] = useState<Record<string, { ref: string; date: string; file: File | null }>>({});
  const [rowErr, setRowErr] = useState<Record<string, string>>({});

  const method = methods.data?.find((m) => m.id === (methodId || methods.data?.[0]?.id));

  async function create(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try { await post('/investor/deposits', { methodId: method!.id, amount }, true); setAmount(''); await deps.reload(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not start the deposit.'); } finally { setBusy(false); }
  }
  async function sendReceipt(d: Dep) {
    const f = bankRef[d.id];
    setRowErr((o) => ({ ...o, [d.id]: '' }));
    try {
      if (!f?.file || !f.ref || !f.date) throw new Error('Please add the bank reference, the transfer date and the receipt.');
      const up = await upload<{ key: string }>('/investor/receipts', f.file);
      await post(`/investor/deposits/${d.id}/receipt`, { bankReference: f.ref, transferDate: f.date, receiptKey: up.key }, true);
      await deps.reload();
    } catch (x) { setRowErr((o) => ({ ...o, [d.id]: x instanceof Error ? x.message : 'Could not send.' })); }
  }
  async function cancel(id: string) {
    try { await post(`/investor/deposits/${id}/cancel`); await deps.reload(); } catch (x) { setRowErr((o) => ({ ...o, [id]: x instanceof Error ? x.message : 'Could not cancel.' })); }
  }
  const set = (id: string, k: 'ref' | 'date' | 'file', v: string | File | null) => setBankRef((o) => ({ ...o, [id]: { ...({ ref: '', date: '', file: null } as { ref: string; date: string; file: File | null }), ...o[id], [k]: v } }));

  return (
    <DashboardShell title="Deposit" role="INVESTOR" nav={investorNav}>
      <KycBanner status={me?.investor?.kycStatus} />
      <div className="grid-2">
        <section className="panel page-stack">
          <h2>Add money by bank transfer</h2>
          {methods.busy && !methods.data ? <Spinner /> : null}
          {methods.data?.length === 0 ? <Empty>Deposits are not open yet.</Empty> : null}
          {method ? (
            <form className="dform" onSubmit={create}>
              {methods.data!.length > 1 ? (
                <label>Payment method
                  <select value={method.id} onChange={(e) => setMethodId(e.target.value)}>{methods.data!.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
                </label>
              ) : null}
              <div className="kv">
                <div><span>Bank</span><b>{method.bankName}</b></div>
                <div><span>Account name</span><b>{method.accountName}</b></div>
                <div><span>Account number</span><b>{method.accountNumber}</b></div>
              </div>
              <p style={{ color: 'var(--muted)', fontSize: 13 }}>{method.instructions}</p>
              <label>Amount in RM ({rm(method.minAmount)} – {rm(method.maxAmount)})
                <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} required />
              </label>
              <button className="btn btn-gold" disabled={busy || !amount}>{busy ? 'Please wait…' : 'I want to deposit this amount'}</button>
              <Err>{error}</Err>
            </form>
          ) : null}
        </section>
        <section className="panel page-stack">
          <h2>How it works</h2>
          <ol style={{ paddingLeft: 18, lineHeight: 1.8, color: 'var(--muted)' }}>
            <li>Enter the amount and press the button. You get a reference.</li>
            <li>Transfer the money to the bank account shown, and write the reference in the transfer.</li>
            <li>Come back, add the bank reference, the date and your receipt.</li>
            <li>We check it. After we approve it, the money appears in your wallet.</li>
          </ol>
        </section>
      </div>

      <section className="panel" style={{ marginTop: 18 }}>
        <h2>My deposits</h2>
        <Err>{deps.error}</Err>
        {deps.data?.length === 0 ? <Empty>No deposits yet.</Empty> : null}
        {deps.data?.map((d) => (
          <div key={d.id} style={{ borderTop: '1px solid var(--line)', padding: '14px 0', display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <b>{d.reference} · {rm(d.amount)}</b><span><Pill text={d.status} /> <small style={{ color: 'var(--muted)' }}>{niceDate(d.createdAt)}</small></span>
            </div>
            {d.status === 'PENDING' ? (
              <div className="dform" style={{ maxWidth: 'none' }}>
                <Note>{d.transferNote}</Note>
                <label>Bank reference from your transfer<input value={bankRef[d.id]?.ref ?? ''} onChange={(e) => set(d.id, 'ref', e.target.value)} /></label>
                <label>Transfer date<input type="date" value={bankRef[d.id]?.date ?? ''} onChange={(e) => set(d.id, 'date', e.target.value)} /></label>
                <label>Receipt (photo or PDF)<input type="file" accept="image/*,application/pdf" onChange={(e) => set(d.id, 'file', e.target.files?.[0] ?? null)} /></label>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button className="btn btn-gold" onClick={() => sendReceipt(d)} type="button">Send receipt</button>
                  <button className="btn" onClick={() => cancel(d.id)} type="button">Cancel</button>
                </div>
              </div>
            ) : null}
            {d.status === 'UNDER_REVIEW' ? <Note>We received your receipt and are checking it.</Note> : null}
            {d.decisionNote ? <Err>{`Not approved: ${d.decisionNote}`}</Err> : null}
            <Err>{rowErr[d.id]}</Err>
          </div>
        ))}
      </section>
    </DashboardShell>
  );
}
