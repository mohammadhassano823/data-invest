'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, KycBanner, Note, Pill, Spinner } from '@/components/dash/ui';
import { get, niceDate, post, rm } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type B = { id: string; bankName: string; accountNumber: string; status: string };
type W = { id: string; reference: string; amount: string; fee: string; netAmount: string; status: string; bank?: string; paymentReference: string | null; note: string | null; createdAt: string };

export default function Withdraw() {
  const { me } = useAuth();
  const banks = useLoad<B[]>('/investor/bank-accounts');
  const rules = useLoad<{ min: string; max: string; fee: string; processing: string }>('/investor/withdrawal-rules');
  const list = useLoad<W[]>('/investor/withdrawals');
  const [f, setF] = useState({ bankAccountId: '', amount: '', code: '' });
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const verified = banks.data?.filter((b) => b.status === 'VERIFIED') ?? [];
  const bank = f.bankAccountId || verified[0]?.id || '';
  void get;

  async function ask() { setError(null); try { await post('/investor/withdrawals/otp'); setSent(true); setOk('We emailed you a 6-digit code.'); } catch (x) { setError(x instanceof Error ? x.message : 'Could not send the code.'); } }
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null); setOk(null);
    try { await post('/investor/withdrawals', { bankAccountId: bank, amount: f.amount, code: f.code }, true); setOk('Request sent. We will check it and pay to your bank account.'); setF({ bankAccountId: '', amount: '', code: '' }); setSent(false); await list.reload(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not send.'); } finally { setBusy(false); }
  }
  async function cancel(id: string) { try { await post(`/investor/withdrawals/${id}/cancel`); await list.reload(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not cancel.'); } }
  return (
    <DashboardShell title="Withdraw" role="INVESTOR" nav={investorNav}>
      <KycBanner status={me?.investor?.kycStatus} />
      <Err>{error ?? list.error}</Err><Note>{ok}</Note>
      <div className="grid-2">
        <section className="panel page-stack">
          <h2>Withdraw to your bank</h2>
          {rules.data ? <p style={{ color: 'var(--muted)', fontSize: 13 }}>Minimum {rm(rules.data.min)}{Number(rules.data.max) > 0 ? ` · maximum ${rm(rules.data.max)}` : ''} · fee {rm(rules.data.fee)} · {rules.data.processing}</p> : null}
          {banks.busy && !banks.data ? <Spinner /> : null}
          {verified.length === 0 ? <Empty>You need a verified bank account first. Add one under Bank Accounts and wait for an admin to check it.</Empty> : (
            <form className="dform" onSubmit={go}>
              <label>To<select value={bank} onChange={(e) => setF({ ...f, bankAccountId: e.target.value })}>{verified.map((b) => <option key={b.id} value={b.id}>{b.bankName} {b.accountNumber}</option>)}</select></label>
              <label>Amount (RM)<input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^0-9.]/g, '') })} required /></label>
              {sent ? <label>6-digit code from your email<input inputMode="numeric" maxLength={6} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, '') })} required /></label> : null}
              {sent ? <button className="btn btn-gold" disabled={busy}>{busy ? 'Sending…' : 'Confirm withdrawal'}</button> : <button type="button" className="btn btn-gold" onClick={ask} disabled={!f.amount}>Send me a code</button>}
            </form>
          )}
        </section>
        <section className="panel">
          <h2>Your requests</h2>
          {list.data?.length === 0 ? <Empty>No withdrawals yet.</Empty> : list.data?.map((w) => (
            <div key={w.id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0' }}>
              <b>{rm(w.amount)}</b> <Pill text={w.status} /> <span style={{ color: 'var(--muted)', fontSize: 13 }}>{w.reference} · {niceDate(w.createdAt)}</span>
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>{w.bank} · you receive {rm(w.netAmount)}{w.paymentReference ? ` · bank reference ${w.paymentReference}` : ''}</div>
              {w.note ? <div style={{ fontSize: 13, color: '#b42318' }}>{w.note}</div> : null}
              {['PENDING', 'UNDER_REVIEW'].includes(w.status) ? <button className="btn" style={{ marginTop: 6 }} onClick={() => cancel(w.id)}>Cancel</button> : null}
            </div>
          ))}
        </section>
      </div>
    </DashboardShell>
  );
}
