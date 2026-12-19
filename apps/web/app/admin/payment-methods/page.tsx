'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pill, Spinner } from '@/components/dash/ui';
import { api, post, rm } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type M = { id: string; name: string; bankName: string; accountName: string; accountNumber: string; instructions: string; minAmount: string; maxAmount: string; displayOrder: number; enabled: boolean };
const blank = { name: 'Bank transfer', bankName: '', accountName: '', accountNumber: '', instructions: 'Transfer the amount, write the reference in the transfer note, then upload your receipt.', minAmount: '50.00', maxAmount: '10000.00', displayOrder: 0, enabled: true };

export default function PaymentMethods() {
  const l = useLoad<M[]>('/admin/payment-methods');
  const [f, setF] = useState(blank);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement>) => setF((o) => ({ ...o, [k]: k === 'displayOrder' ? Number(e.target.value) : e.target.value }));

  async function add(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try { await post('/admin/payment-methods', f); setF(blank); await l.reload(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not save.'); } finally { setBusy(false); }
  }
  async function toggle(m: M) {
    try { const { id, ...rest } = m; await api('PUT', `/admin/payment-methods/${id}`, { ...rest, enabled: !m.enabled }); await l.reload(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not save.'); }
  }
  return (
    <DashboardShell title="Payment Methods" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? l.error}</Err>
      {l.busy && !l.data ? <Spinner /> : null}
      <div className="grid-2">
        <section className="panel">
          <h2>Where investors send money</h2>
          {l.data?.length === 0 ? <Empty>Add the company bank account first. Investors cannot deposit until you do.</Empty> : null}
          {l.data?.map((m) => (
            <div key={m.id} style={{ borderTop: '1px solid var(--line)', padding: '12px 0', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <div><b>{m.name}</b> <Pill text={m.enabled ? 'ACTIVE' : 'PAUSED'} /><div style={{ fontSize: 13, color: 'var(--muted)' }}>{m.bankName} · {m.accountName} · {m.accountNumber}<br />{rm(m.minAmount)} – {rm(m.maxAmount)}</div></div>
              <button className="btn" onClick={() => toggle(m)}>{m.enabled ? 'Pause' : 'Turn on'}</button>
            </div>
          ))}
        </section>
        <section className="panel">
          <h2>Add a payment method</h2>
          <form className="dform" onSubmit={add}>
            <label>Name<input value={f.name} onChange={set('name')} required /></label>
            <label>Bank name<input value={f.bankName} onChange={set('bankName')} required /></label>
            <label>Account name<input value={f.accountName} onChange={set('accountName')} required /></label>
            <label>Account number<input value={f.accountNumber} onChange={set('accountNumber')} required /></label>
            <label>Instructions for the investor<input value={f.instructions} onChange={set('instructions')} required /></label>
            <label>Smallest deposit (RM)<input value={f.minAmount} onChange={set('minAmount')} required /></label>
            <label>Largest deposit (RM)<input value={f.maxAmount} onChange={set('maxAmount')} required /></label>
            <button className="btn btn-gold" disabled={busy}>{busy ? 'Please wait…' : 'Save'}</button>
          </form>
        </section>
      </div>
    </DashboardShell>
  );
}
