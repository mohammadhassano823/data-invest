'use client';
import Link from 'next/link';
import DashboardShell from '@/components/DashboardShell';
import { Pill } from '@/components/dash/ui';
import { useAuth } from '@/lib/auth';
import { investorNav } from '@/lib/nav';

export default function Profile() {
  const { me } = useAuth();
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
      </section>
    </DashboardShell>
  );
}
