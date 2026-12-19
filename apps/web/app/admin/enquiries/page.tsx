'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pager, Pill, Spinner, usePaged } from '@/components/dash/ui';
import { niceDate, post } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type E = { id: string; name: string; email: string; phone: string | null; message: string; createdAt: string; handledAt: string | null };

export default function Enquiries() {
  const [h, setH] = useState('no'); const [q, setQ] = useState('');
  const l = useLoad<E[]>(`/admin/enquiries?handled=${h}`);
  const [err, setErr] = useState<string | null>(null);
  const rows = (l.data ?? []).filter((r) => !q || `${r.name} ${r.email} ${r.message}`.toLowerCase().includes(q.toLowerCase()));
  const pg = usePaged(rows);
  async function done(id: string) { if (!confirm('Mark this enquiry as handled?')) return; try { await post(`/admin/enquiries/${id}/handled`); await l.reload(); } catch (e) { setErr(e instanceof Error ? e.message : 'Failed.'); } }
  return (
    <DashboardShell title="Enquiries" role="SUPER_ADMIN" nav={adminNav}>
      <div className="toolbar"><input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={h} onChange={(e) => setH(e.target.value)}><option value="no">Not handled</option><option value="yes">Handled</option><option value="">All</option></select>
        {q || h !== 'no' ? <button className="btn" onClick={() => { setQ(''); setH('no'); }}>Clear filters</button> : null}</div>
      <Err>{l.error ?? err}</Err>{l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        {l.data && rows.length === 0 ? <Empty>No enquiries.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Message</th><th>Date</th><th>Status</th><th /></tr></thead><tbody>
            {pg.slice.map((r) => <tr key={r.id}><td>{r.name}</td><td><a href={`mailto:${r.email}`}>{r.email}</a></td><td>{r.phone ?? '—'}</td><td style={{ maxWidth: 380, whiteSpace: 'pre-wrap' }}>{r.message}</td><td>{niceDate(r.createdAt)}</td><td><Pill text={r.handledAt ? 'HANDLED' : 'NEW'} /></td><td>{!r.handledAt ? <button className="btn" onClick={() => done(r.id)}>Mark as handled</button> : null}</td></tr>)}
          </tbody></table></div>
        )}
        <Pager {...pg} />
      </section>
    </DashboardShell>
  );
}
