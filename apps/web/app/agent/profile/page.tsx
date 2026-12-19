'use client';
import Link from 'next/link';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pill, Spinner } from '@/components/dash/ui';
import { post } from '@/lib/api';
import { agentNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Prof = { fullName: string; email: string; phone: string; status: string; referralCode: string | null; businessName: string | null; payoutAccounts: { id: string; bankName: string; holderName: string; accountNumber: string; status: string }[] };

export default function AgentProfile() {
  const p = useLoad<Prof>('/agent/profile');
  const [f, setF] = useState({ bankName: '', holderName: '', accountNumber: '' });
  const [error, setError] = useState<string | null>(null); const [done, setDone] = useState<string | null>(null);
  async function addBank(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    try { await post('/agent/payout-account', f); setF({ bankName: '', holderName: '', accountNumber: '' }); setDone('Saved. An admin will check it before any commission is sent.'); await p.reload(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not save.'); }
  }
  const d = p.data;
  return (
    <DashboardShell title="Profile" role="AGENT" nav={agentNav}>
      <Err>{p.error ?? error}</Err><Note>{done}</Note>{p.busy && !d ? <Spinner /> : null}
      {d ? (
        <div className="page-stack">
          <section className="panel"><h2>Your details</h2>
            <div className="kv"><div><span>Name</span><b>{d.fullName}</b></div><div><span>Email</span><b>{d.email}</b></div><div><span>Phone</span><b>{d.phone}</b></div><div><span>Agent status</span><b><Pill text={d.status} /></b></div><div><span>Referral code</span><b>{d.referralCode ?? '—'}</b></div></div>
            <p><Link className="btn" href="/change-password">Change password</Link> <Link className="btn" href="/security">Devices and sign-ins</Link></p>
          </section>
          <section className="panel"><h2>Where we pay your commission</h2>
            {d.payoutAccounts.length === 0 ? <Empty>No bank account yet.</Empty> : d.payoutAccounts.map((b) => <div key={b.id} style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}><b>{b.bankName}</b> · {b.holderName} · {b.accountNumber} <Pill text={b.status} /></div>)}
            <form className="dform" onSubmit={addBank} style={{ maxWidth: 480, marginTop: 12 }}>
              <label>Bank<input value={f.bankName} onChange={(e) => setF({ ...f, bankName: e.target.value })} required /></label>
              <label>Account holder name<input value={f.holderName} onChange={(e) => setF({ ...f, holderName: e.target.value })} required /></label>
              <label>Account number<input inputMode="numeric" value={f.accountNumber} onChange={(e) => setF({ ...f, accountNumber: e.target.value.replace(/\D/g, '') })} required /></label>
              <button className="btn">Add bank account</button>
            </form>
          </section>
        </div>
      ) : null}
    </DashboardShell>
  );
}
