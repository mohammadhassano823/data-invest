'use client';
import DashboardShell from '@/components/DashboardShell';
import StatementPanel from '@/components/dash/StatementPanel';
import { download } from '@/lib/api';
import { investorNav } from '@/lib/nav';
import { useState } from 'react';
import { Err } from '@/components/dash/ui';

export default function Statements() {
  const [err, setErr] = useState<string | null>(null);
  return (
    <DashboardShell title="Statements" role="INVESTOR" nav={investorNav}>
      <StatementPanel path="/investor/statement" />
      <section className="panel page-stack" style={{ marginTop: 16 }}>
        <h2>Share statement</h2>
        <p style={{ color: 'var(--muted)' }}>Your shares, purchases and dividends. It is empty if you hold no shares.</p>
        <Err>{err}</Err>
        <button className="btn" style={{ width: 'fit-content' }} onClick={() => download('/investor/shares/statement', 'share-statement.pdf').catch((e) => setErr(e.message))}>Download share statement (PDF)</button>
      </section>
    </DashboardShell>
  );
}
