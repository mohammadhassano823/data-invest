'use client';
import Link from 'next/link';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Err, Note, Pill } from '@/components/dash/ui';
import { download, post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { investorNav } from '@/lib/nav';

export default function Profile() {
  const { me } = useAuth();
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function closeAccount() {
    if (!confirm('Close your account? You must have no money in the wallet and no running investments. Financial records are kept as the law requires.')) return;
    setErr(null); setMsg(null);
    try { const r = await post('/me/close-account', { confirm: true }); setMsg(r.message); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not send.'); }
  }
  return (
    <DashboardShell title="Profile" role="INVESTOR" nav={investorNav}>
      <section className="panel page-stack">
        <div className="kv">
          <div><span>Name</span><b>{me?.investor?.fullName}</b></div>
          <div><span>Email</span><b>{me?.email}</b></div>
          <div><span>Identity check</span><Pill text={me?.investor?.kycStatus ?? ''} /></div>
          <div><span>Account</span><Pill text={me?.status ?? ''} /></div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link className="btn" href="/investor/kyc">Identity check</Link>
          <Link className="btn" href="/investor/bank">Bank accounts</Link>
          <Link className="btn" href="/change-password">Change password</Link>
          <Link className="btn" href="/security">Sessions and sign-in history</Link>
        </div>
        <Err>{err}</Err><Note>{msg}</Note>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => download('/me/data-export', 'my-data.json').catch((e) => setErr(e.message))}>Download my data</button>
          <button className="btn" onClick={closeAccount}>Close my account</button>
        </div>
      </section>
    </DashboardShell>
  );
}
