'use client';
import DashboardShell from '@/components/DashboardShell';
import StatementPanel from '@/components/dash/StatementPanel';
import { investorNav } from '@/lib/nav';

export default function Statements() {
  return (
    <DashboardShell title="Statements" role="INVESTOR" nav={investorNav}>
      <StatementPanel path="/investor/statement" />
    </DashboardShell>
  );
}
