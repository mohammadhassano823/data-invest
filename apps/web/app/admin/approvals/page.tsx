'use client';
import Link from 'next/link';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pager, Pill, Spinner, usePaged } from '@/components/dash/ui';
import { niceDate } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';
import { rm } from '@/lib/api';

type R = { type: string; id: string; reference: string; user: string; amount: string | null; submittedAt: string; waitingMinutes: number; link: string };
const TYPES = ['DEPOSIT', 'WITHDRAWAL', 'INVESTMENT', 'KYC', 'BANK_ACCOUNT', 'AGENT', 'SUPPORT', 'SHARE_ORDER'];
const wait = (m: number) => (m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`);

export default function Approvals() {
  const [type, setType] = useState(''); const [q, setQ] = useState(''); const [min, setMin] = useState('');
  const l = useLoad<R[]>(`/admin/approvals${type ? `?type=${type}` : ''}`);
  const rows = (l.data ?? []).filter((r) => (!q || `${r.user} ${r.reference}`.toLowerCase().includes(q.toLowerCase())) && (!min || Number(r.amount ?? 0) >= Number(min)));
  const pg = usePaged(rows);
  return (
    <DashboardShell title="Approvals" role="SUPER_ADMIN" nav={adminNav}>
      <div className="toolbar">
        <input placeholder="Search user or reference" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Type"><option value="">All types</option>{TYPES.map((t) => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}</select>
        <input type="number" placeholder="Minimum amount" value={min} onChange={(e) => setMin(e.target.value)} />
        {q || type || min ? <button className="btn" onClick={() => { setQ(''); setType(''); setMin(''); }}>Clear filters</button> : null}
      </div>
      <Err>{l.error}</Err>{l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        {l.data && rows.length === 0 ? <Empty>Nothing is waiting. 🎉</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Type</th><th>Reference</th><th>User</th><th>Amount</th><th>Submitted</th><th>Waiting</th><th /></tr></thead><tbody>
            {pg.slice.map((r) => <tr key={`${r.type}-${r.id}`}><td><Pill text={r.type} /></td><td>{r.reference}</td><td>{r.user}</td><td>{r.amount ? rm(r.amount) : '—'}</td><td>{niceDate(r.submittedAt)}</td><td>{wait(r.waitingMinutes)}</td><td><Link className="btn btn-gold" style={{ padding: '6px 12px' }} href={r.link}>Review</Link></td></tr>)}
          </tbody></table></div>
        )}
        <Pager {...pg} />
      </section>
    </DashboardShell>
  );
}
