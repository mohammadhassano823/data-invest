'use client';
import Link from 'next/link';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pager, Pill, Spinner, usePaged } from '@/components/dash/ui';
import LossForm from '@/components/dash/LossForm';
import { post, rm } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type P = { id: string; code: string; status: string; isPublic: boolean; category: string | null; name: string; currentVersion: number | null; hasDraft: boolean; minAmount: string | null; maxAmount: string | null; roiPercent: string | null; fixedProfit: string | null; durationValue: number | null; durationUnit: string | null; investors: number; invested: string; capacityUsedPercent: number };

export default function AdminPlans() {
  const l = useLoad<P[]>('/admin/plans');
  const [error, setError] = useState<string | null>(null); const [ok, setOk] = useState<string | null>(null); const [lossPlan, setLossPlan] = useState<string | null>(null);
  const [q, setQ] = useState(''); const [st, setSt] = useState(''); const [vis, setVis] = useState(''); const [cat, setCat] = useState('');
  const rows = (l.data ?? []).filter((p) => (!q || `${p.name} ${p.code}`.toLowerCase().includes(q.toLowerCase())) && (!st || p.status === st) && (!vis || (vis === 'public' ? p.isPublic : !p.isPublic)) && (!cat || p.category === cat));
  const pg = usePaged(rows);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setOk(null); try { await fn(); setOk(done); await l.reload(); } catch (x) { setError(x instanceof Error ? x.message : 'Failed.'); } };
  async function status(p: P, s: 'ACTIVE' | 'PAUSED' | 'CLOSED') {
    const reason = s === 'ACTIVE' ? undefined : prompt(`${s === 'CLOSED' ? 'Close' : 'Pause'} ${p.name}? Existing investments continue. Reason:`) ?? ''; if (s !== 'ACTIVE' && !reason) return;
    if (s === 'CLOSED' && !confirm('A closed plan can never be reopened. Close it?')) return;
    await run(() => post(`/admin/plans/${p.id}/status`, { status: s, reason }), 'Saved.');
  }
  return (
    <DashboardShell title="Investment Plans" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? l.error}</Err><Note>{ok}</Note>
      <div className="toolbar">
        <input placeholder="Search name or code" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={st} onChange={(e) => setSt(e.target.value)} aria-label="Status"><option value="">All statuses</option>{['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'CLOSED'].map((s) => <option key={s}>{s}</option>)}</select>
        <select value={vis} onChange={(e) => setVis(e.target.value)} aria-label="Visibility"><option value="">Public or hidden</option><option value="public">Public</option><option value="hidden">Hidden</option></select>
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{[...new Set((l.data ?? []).map((p) => p.category).filter(Boolean))].map((c) => <option key={c!}>{c}</option>)}</select>
        {q || st || vis || cat ? <button className="btn" onClick={() => { setQ(''); setSt(''); setVis(''); setCat(''); }}>Clear filters</button> : null}
        <Link href="/admin/plans/edit" className="btn btn-gold">New plan</Link>
      </div>
      {l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        {l.data && rows.length === 0 ? <Empty>No plans match. Create the first one.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Code</th><th>Name</th><th>Amount</th><th>ROI</th><th>Duration</th><th>Investors</th><th>Invested</th><th>Capacity used</th><th>Version</th><th>Status</th><th /></tr></thead><tbody>
            {pg.slice.map((p) => (
              <tr key={p.id}>
                <td>{p.code}</td><td><b>{p.name}</b>{!p.isPublic ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>hidden</div> : null}</td>
                <td>{p.minAmount ? (p.minAmount === p.maxAmount ? rm(p.minAmount) : `${rm(p.minAmount)} – ${rm(p.maxAmount)}`) : '—'}</td><td>{p.roiPercent ? `${p.roiPercent}%` : p.fixedProfit ? rm(p.fixedProfit) : '—'}</td>
                <td>{p.durationValue} {p.durationUnit?.toLowerCase()}</td><td>{p.investors}</td><td>{rm(p.invested)}</td><td>{p.capacityUsedPercent}%</td><td>{p.currentVersion ?? '—'}{p.hasDraft ? ' (draft)' : ''}</td><td><Pill text={p.currentVersion ? p.status : 'DRAFT'} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <Link className="btn" style={{ padding: '4px 10px' }} href={`/admin/plans/edit?id=${p.id}`}>{p.hasDraft ? 'Edit' : 'View versions'}</Link>{' '}
                  <button className="btn" style={{ padding: '4px 10px' }} onClick={() => run(() => post(`/admin/plans/${p.id}/copy`), 'Copied as a new draft.')}>Copy</button>{' '}
                  <button className="btn" style={{ padding: '4px 10px' }} title="Draft copy that opens at the daily hour (12:00 noon by default, change it in Settings) and closes at the same hour the next day" onClick={() => run(() => post(`/admin/plans/${p.id}/daily-copy`, {}), 'Daily copy made as a draft (12:00 noon to 12:00 noon, Malaysia time). Check it, then publish.')}>Copy for next day</button>{' '}
                  {p.status === 'ACTIVE' ? <button className="btn" style={{ padding: '4px 10px' }} onClick={() => status(p, 'PAUSED')}>Pause</button> : null}
                  {p.status === 'PAUSED' ? <button className="btn" style={{ padding: '4px 10px' }} onClick={() => status(p, 'ACTIVE')}>Resume</button> : null}
                  {p.currentVersion && p.status !== 'CLOSED' ? <> <button className="btn" style={{ padding: '4px 10px' }} onClick={() => status(p, 'CLOSED')}>Close</button></> : null}
                  {p.currentVersion ? <> <button className="btn" style={{ padding: '4px 10px' }} onClick={() => setLossPlan(lossPlan === p.id ? null : p.id)}>Record loss</button></> : null}
                  {!p.currentVersion && p.investors === 0 ? <> <button className="btn" style={{ padding: '4px 10px' }} onClick={() => { if (confirm('Delete this draft plan?')) void run(() => import('@/lib/api').then((m) => m.api('DELETE', `/admin/plans/${p.id}`)), 'Deleted.'); }}>Delete</button></> : null}
                </td>
              </tr>
            ))}
          </tbody></table></div>
        )}
        <Pager {...pg} />
        {lossPlan ? <div style={{ marginTop: 14 }}><LossForm target={{ kind: 'plan', id: lossPlan }} onDone={() => setLossPlan(null)} /></div> : null}
      </section>
    </DashboardShell>
  );
}
