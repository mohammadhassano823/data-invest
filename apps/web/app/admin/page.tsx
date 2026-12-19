'use client';
import Link from 'next/link';
import DashboardShell from '@/components/DashboardShell';
import { Icon } from '@/components/Icons';
import { Err } from '@/components/dash/ui';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

const count = (d: unknown[] | null) => (d ? d.length : '…');

export default function Admin() {
  const kyc = useLoad<unknown[]>('/admin/kyc');
  const dep = useLoad<unknown[]>('/admin/deposits?status=UNDER_REVIEW');
  const inv = useLoad<unknown[]>('/admin/investments?status=UNDER_REVIEW');
  const wd = useLoad<unknown[]>('/admin/withdrawals');
  return (
    <DashboardShell title="Super Admin Dashboard" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{kyc.error ?? dep.error ?? inv.error}</Err>
      <h2 style={{ margin: '0 0 12px' }}>Waiting for you</h2>
      <div className="cards c4">
        <Link href="/admin/kyc" className="kpi t-mint"><span className="ico"><Icon name="users" size={22} /></span><div><b>{count(kyc.data)}</b><span>Identity checks</span></div></Link>
        <Link href="/admin/deposits" className="kpi t-blue"><span className="ico"><Icon name="deposit" size={22} /></span><div><b>{count(dep.data)}</b><span>Deposits to approve</span></div></Link>
        <Link href="/admin/investments" className="kpi t-sand"><span className="ico"><Icon name="chart" size={22} /></span><div><b>{count(inv.data)}</b><span>Investments to approve</span></div></Link>
        <div className="kpi t-sky"><span className="ico"><Icon name="withdraw" size={22} /></span><div><b>{count(wd.data)}</b><span>Withdrawals open</span></div></div>
      </div>
      <p style={{ color: 'var(--muted)', marginTop: 24 }}>Withdrawals, bank accounts, profit and returns screens are the next ones to be added.</p>
    </DashboardShell>
  );
}
