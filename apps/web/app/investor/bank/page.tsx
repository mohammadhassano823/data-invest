'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, KycBanner, Note, Pill, Spinner } from '@/components/dash/ui';
import { api, post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type B = { id: string; bankName: string; holderName: string; accountNumber: string; status: string; note: string | null };

export default function Bank() {
  const { me } = useAuth();
  const l = useLoad<B[]>('/investor/bank-accounts');
  const [f, setF] = useState({ bankName: '', holderName: me?.investor?.fullName ?? '', accountNumber: '', code: '' });
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((o) => ({ ...o, [k]: e.target.value }));

  async function ask() { setError(null); try { await post('/investor/bank-accounts/otp'); setSent(true); setOk('We emailed you a 6-digit code.'); } catch (x) { setError(x instanceof Error ? x.message : 'Could not send the code.'); } }
  async function add(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null); setOk(null);
    try { await post('/investor/bank-accounts', f); setOk('Saved. An admin will check it before you can withdraw to it.'); setF({ ...f, accountNumber: '', code: '' }); setSent(false); await l.reload(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not save.'); } finally { setBusy(false); }
  }
  async function remove(id: string) { if (!confirm('Remove this bank account?')) return; try { await api('DELETE', `/investor/bank-accounts/${id}`); await l.reload(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not remove.'); } }
  return (
    <DashboardShell title="Bank Accounts" role="INVESTOR" nav={investorNav}>
      <KycBanner status={me?.investor?.kycStatus} />
      <Err>{error ?? l.error}</Err><Note>{ok}</Note>
      <div className="grid-2">
        <section className="panel">
          <h2>Your bank accounts</h2>
          {l.busy && !l.data ? <Spinner /> : null}
          {l.data?.length === 0 ? <Empty>No bank account yet.</Empty> : l.data?.map((b) => (
            <div key={b.id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <div><b>{b.bankName}</b> <Pill text={b.status} /><div style={{ fontSize: 13, color: 'var(--muted)' }}>{b.holderName} · {b.accountNumber}</div>{b.note ? <div style={{ fontSize: 13, color: '#b42318' }}>{b.note}</div> : null}</div>
              <button className="btn" onClick={() => remove(b.id)}>Remove</button>
            </div>
          ))}
        </section>
        <section className="panel page-stack">
          <h2>Add a bank account</h2>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>The account must be in your own name, the same as on your identity check.</p>
          <form className="dform" onSubmit={add}>
            <label>Bank<input value={f.bankName} onChange={set('bankName')} required /></label>
            <label>Account holder name<input value={f.holderName} onChange={set('holderName')} required /></label>
            <label>Account number<input inputMode="numeric" value={f.accountNumber} onChange={set('accountNumber')} required /></label>
            {sent ? <label>6-digit code from your email<input inputMode="numeric" maxLength={6} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, '') })} required /></label> : null}
            {sent ? <button className="btn btn-gold" disabled={busy}>{busy ? 'Saving…' : 'Save account'}</button> : <button type="button" className="btn btn-gold" onClick={ask}>Send me a code</button>}
          </form>
        </section>
      </div>
    </DashboardShell>
  );
}
