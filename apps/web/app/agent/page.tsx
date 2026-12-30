'use client';
import Link from 'next/link';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, rm } from '@/lib/api';
import { agentNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Prof = { fullName: string; status: string; referralCode: string | null; rejectionReason: string | null };
type Sum = {
  customers: number; kycApprovedCustomers: number; activeInvestments: number; invested: string; commission: { pending: string; approved: string; paid: string; reversed: string };
  newestCustomers: { id: string; name: string; joined: string; kycStatus: string }[]; upcomingMaturities: { reference: string; customer: string; amount: string; maturityDate: string }[];
};

export default function Agent() {
  const p = useLoad<Prof>('/agent/profile');
  const ok = p.data?.status === 'APPROVED';
  const s = useLoad<Sum>(ok ? '/agent/summary' : null);
  const an = useLoad<{ id: string; title: string; message: string }[]>(ok ? '/announcements' : null);
  const [done, setDone] = useState<string | null>(null);
  const link = typeof window !== 'undefined' && p.data?.referralCode ? `${window.location.origin}/register?ref=${p.data.referralCode}` : '';
  const d = s.data;
  return (
    <DashboardShell title="Home" role="AGENT" nav={agentNav}>
      <Err>{p.error ?? s.error}</Err><Note>{done}</Note>
      {p.busy && !p.data ? <Spinner /> : null}
      {p.data && !ok ? (
        <section className="panel"><h2>Your application</h2><p>Status: <Pill text={p.data.status} /></p>
          {p.data.status === 'APPLIED' ? <p>Thank you. An admin is reviewing your application. You will get a notification when it is decided.</p> : null}
          {p.data.rejectionReason ? <p>Reason: {p.data.rejectionReason}</p> : null}</section>
      ) : null}
      {ok ? (
        <div className="page-stack">
          <section className="panel" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}><div><span style={{ opacity: 0.7 }}>Your registration code (give it to your customers)</span><div style={{ fontSize: 28, fontWeight: 800, letterSpacing: 2 }}>{p.data?.referralCode ?? '—'}</div></div><button className="btn btn-gold" onClick={() => { void navigator.clipboard.writeText(p.data?.referralCode ?? ''); setDone('Registration code copied.'); }}>Copy code</button></section>
          <div className="toolbar"><button className="btn btn-gold" onClick={() => { void navigator.clipboard.writeText(link); setDone('Referral link copied.'); }}>Copy referral link</button><Link href="/agent/investors" className="btn">View customers</Link></div>
          <div className="cards c4">
            <div className="kpi t-blue"><div><b>{d?.customers ?? '—'}</b><span>Total customers</span></div></div>
            <div className="kpi t-mint"><div><b>{d?.kycApprovedCustomers ?? '—'}</b><span>KYC-approved customers</span></div></div>
            <div className="kpi t-sand"><div><b>{d?.activeInvestments ?? '—'}</b><span>Active investments</span></div></div>
            <div className="kpi t-sky"><div><b>{rm(d?.invested)}</b><span>Invested amount</span></div></div>
          </div>
          <div className="cards c4">
            <div className="kpi t-sand"><div><b>{rm(d?.commission.pending)}</b><span>Pending commission</span></div></div>
            <div className="kpi t-mint"><div><b className="gain">{rm(d?.commission.paid)}</b><span>Paid commission</span></div></div>
          </div>
          <div className="grid-2">
            <section className="panel"><h2>Newest customers</h2>
              {d?.newestCustomers.length === 0 ? <Empty>No customers yet. Share your referral link.</Empty> : d?.newestCustomers.map((c) => <div key={c.id} style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}><Link href={`/agent/investors/${c.id}`}><b>{c.name}</b></Link> · {niceDate(c.joined)} <Pill text={c.kycStatus} /></div>)}
            </section>
            <section className="panel"><h2>Upcoming maturities</h2>
              {d?.upcomingMaturities.length === 0 ? <Empty>Nothing is maturing soon.</Empty> : d?.upcomingMaturities.map((m) => <div key={m.reference} style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}><b>{m.customer}</b> · {rm(m.amount)} · {niceDate(m.maturityDate)}</div>)}
            </section>
          </div>
          <section className="panel"><h2>Announcements</h2>{an.data?.length === 0 ? <Empty>No announcements.</Empty> : an.data?.map((a) => <div key={a.id} style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}><b>{a.title}</b><div style={{ fontSize: 13 }}>{a.message}</div></div>)}</section>
        </div>
      ) : null}
    </DashboardShell>
  );
}
