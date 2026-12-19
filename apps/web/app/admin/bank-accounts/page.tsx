'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, post } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type B = { id: string; bankName: string; holderName: string; accountNumber: string; investorName: string; createdAt: string };
export default function AdminBanks() {
  const l = useLoad<B[]>('/admin/bank-accounts');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setOk(null); try { await fn(); setOk(done); await l.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); } };
  return (
    <DashboardShell title="Bank Accounts to check" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? l.error}</Err><Note>{ok}</Note>{l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>Check that the account holder name is the same person as the investor. Withdrawals are only paid to a verified account.</p>
        {l.data?.length === 0 ? <Empty>Nothing waiting.</Empty> : l.data?.map((b) => (
          <div key={b.id} style={{ borderTop: '1px solid var(--line)', padding: '12px 0', display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div><b>{b.bankName}</b> <Pill text="PENDING" /><div style={{ fontSize: 13, color: 'var(--muted)' }}>Investor: <b>{b.investorName}</b> · holder: <b>{b.holderName}</b> · {b.accountNumber} · {niceDate(b.createdAt)}</div></div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-gold" onClick={() => run(() => post(`/admin/bank-accounts/${b.id}/verify`), 'Verified.')}>Verify</button>
              <button className="btn" onClick={() => { const note = prompt('Why is it rejected? The investor will read this.'); if (note) void run(() => post(`/admin/bank-accounts/${b.id}/reject`, { note }), 'Rejected.'); }}>Reject</button>
            </div>
          </div>
        ))}
      </section>
    </DashboardShell>
  );
}
