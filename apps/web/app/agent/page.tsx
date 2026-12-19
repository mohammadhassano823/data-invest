'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pill, Spinner } from '@/components/dash/ui';
import { post, rm } from '@/lib/api';
import { agentNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Prof = { fullName: string; status: string; referralCode: string | null; rejectionReason: string | null; payoutAccounts: { id: string; bankName: string; holderName: string; accountNumber: string; status: string }[] };
type Sum = { investors: number; invested: string; profitReceived: string; loss: string; commission: { pending: string; approved: string; paid: string } };

export default function Agent() {
  const p = useLoad<Prof>('/agent/profile');
  const ok = p.data?.status === 'APPROVED';
  const s = useLoad<Sum>(ok ? '/agent/summary' : null);
  const [f, setF] = useState({ bankName: '', holderName: '', accountNumber: '' });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const link = typeof window !== 'undefined' && p.data?.referralCode ? `${window.location.origin}/register?ref=${p.data.referralCode}` : '';

  async function addBank(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    try { await post('/agent/payout-account', f); setF({ bankName: '', holderName: '', accountNumber: '' }); setDone('Saved. An admin will check it before any commission is sent.'); await p.reload(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not save.'); }
  }
  return (
    <DashboardShell title="Agent Dashboard" role="AGENT" nav={agentNav}>
      <Err>{p.error ?? error}</Err><Note>{done}</Note>
      {p.busy && !p.data ? <Spinner /> : null}
      {p.data && !ok ? (
        <section className="panel"><h2>Your application</h2><p>Status: <Pill text={p.data.status} /></p>
          {p.data.status === 'APPLIED' ? <p>Thank you. An admin is reviewing your application. You will get a notification when it is decided.</p> : null}
          {p.data.rejectionReason ? <p>Reason: {p.data.rejectionReason}</p> : null}</section>
      ) : null}
      {ok ? (
        <div className="page-stack">
          <div className="cards c4">
            <div className="kpi t-blue"><div><b>{s.data?.investors ?? '—'}</b><span>My investors</span></div></div>
            <div className="kpi t-mint"><div><b>{rm(s.data?.invested)}</b><span>Total invested</span></div></div>
            <div className="kpi t-sand"><div><b>{rm(s.data?.profitReceived)}</b><span>Profit paid to them</span></div></div>
            <div className="kpi t-sky"><div><b className={Number(s.data?.loss ?? 0) > 0 ? 'lossc' : ''}>{rm(s.data?.loss)}</b><span>Losses recorded</span></div></div>
          </div>
          <div className="grid-2">
            <section className="panel">
              <h2>Your referral code</h2>
              <div className="ref-code"><b>{p.data!.referralCode}</b></div>
              <p style={{ fontSize: 13, color: 'var(--muted)', wordBreak: 'break-all' }}>{link}</p>
              <button className="btn btn-gold" onClick={() => { void navigator.clipboard.writeText(link); setDone('Link copied.'); }}>Copy link</button>
            </section>
            <section className="panel">
              <h2>Commission</h2>
              <p>Waiting for approval: <b>{rm(s.data?.commission.pending)}</b><br />Approved, not yet paid: <b>{rm(s.data?.commission.approved)}</b><br />Paid to you: <b className="gain">{rm(s.data?.commission.paid)}</b></p>
              <small style={{ color: 'var(--muted)' }}>Commission is only paid when the company has switched it on. You never hold or handle investor money.</small>
            </section>
          </div>
          <section className="panel">
            <h2>Where we pay your commission</h2>
            {p.data!.payoutAccounts.length === 0 ? <Empty>No bank account yet.</Empty> : p.data!.payoutAccounts.map((b) => <div key={b.id} style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}><b>{b.bankName}</b> · {b.holderName} · {b.accountNumber} <Pill text={b.status} /></div>)}
            <form className="dform" onSubmit={addBank} style={{ maxWidth: 480, marginTop: 12 }}>
              <label>Bank<input value={f.bankName} onChange={(e) => setF({ ...f, bankName: e.target.value })} required /></label>
              <label>Account holder name<input value={f.holderName} onChange={(e) => setF({ ...f, holderName: e.target.value })} required /></label>
              <label>Account number<input inputMode="numeric" value={f.accountNumber} onChange={(e) => setF({ ...f, accountNumber: e.target.value.replace(/\D/g, '') })} required /></label>
              <button className="btn">Add account</button>
            </form>
          </section>
        </div>
      ) : null}
    </DashboardShell>
  );
}
