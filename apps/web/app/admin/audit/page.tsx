'use client';
import { Fragment, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Spinner } from '@/components/dash/ui';
import { download } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Row = { id: string; createdAt: string; actorEmail: string; actorRole: string | null; action: string; recordType: string | null; recordId: string | null; reason: string | null; ipAddress: string | null; oldValue: unknown; newValue: unknown };
const stamp = (d: string) => new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function Audit() {
  const [f, setF] = useState({ actor: '', action: '', recordType: '', from: '', to: '' }); const [page, setPage] = useState(1); const [open, setOpen] = useState<string | null>(null);
  const qs = `${f.actor ? `actor=${encodeURIComponent(f.actor)}&` : ''}${f.action ? `action=${encodeURIComponent(f.action)}&` : ''}${f.recordType ? `recordType=${encodeURIComponent(f.recordType)}&` : ''}${f.from ? `from=${f.from}&` : ''}${f.to ? `to=${f.to}T23:59:59Z&` : ''}`;
  const l = useLoad<{ total: number; pageSize: number; rows: Row[] }>(`/admin/audit-logs?${qs}page=${page}&pageSize=20`);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => { setF({ ...f, [k]: v }); setPage(1); };
  const pages = Math.max(1, Math.ceil((l.data?.total ?? 0) / 20));
  return (
    <DashboardShell title="Audit Log" role="SUPER_ADMIN" nav={adminNav}>
      <div className="toolbar">
        <input placeholder="Person (email)" value={f.actor} onChange={(e) => set('actor', e.target.value)} />
        <input placeholder="Action" value={f.action} onChange={(e) => set('action', e.target.value)} />
        <input placeholder="Record type" value={f.recordType} onChange={(e) => set('recordType', e.target.value)} />
        <input type="date" value={f.from} onChange={(e) => set('from', e.target.value)} aria-label="From" /><input type="date" value={f.to} onChange={(e) => set('to', e.target.value)} aria-label="To" />
        {Object.values(f).some(Boolean) ? <button className="btn" onClick={() => { setF({ actor: '', action: '', recordType: '', from: '', to: '' }); setPage(1); }}>Clear filters</button> : null}
        <button className="btn" onClick={() => download(`/admin/audit-logs/export.csv?${qs}`, 'audit-log.csv').catch((e) => setErr(e.message))}>Export</button>
      </div>
      <p style={{ color: 'var(--muted)', fontSize: 13 }}>The audit log can only be read. Nobody can edit or clear it.</p>
      <Err>{l.error ?? err}</Err>{l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        {l.data?.rows.length === 0 ? <Empty>No entries match.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Time (Malaysia)</th><th>Person</th><th>Action</th><th>Record</th><th>Reason</th><th>IP address</th><th /></tr></thead><tbody>
            {l.data?.rows.map((r) => (
              <Fragment key={r.id}>
                <tr><td>{stamp(r.createdAt)}</td><td>{r.actorEmail}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.actorRole}</div></td><td><b>{r.action}</b></td><td>{r.recordType} <small>{r.recordId?.slice(0, 8)}</small></td><td>{r.reason ?? '—'}</td><td>{r.ipAddress ?? '—'}</td><td>{r.oldValue || r.newValue ? <button className="btn" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? 'Hide' : 'Details'}</button> : null}</td></tr>
                {open === r.id ? <tr key={`${r.id}-d`}><td colSpan={7}><div className="grid-2"><div><b>Old value</b><pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{JSON.stringify(r.oldValue, null, 2) ?? '—'}</pre></div><div><b>New value</b><pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{JSON.stringify(r.newValue, null, 2) ?? '—'}</pre></div></div></td></tr> : null}
              </Fragment>
            ))}
          </tbody></table></div>
        )}
        <div className="pager"><span>{l.data?.total ?? 0} entries · page {page} of {pages}</span><button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></div>
      </section>
    </DashboardShell>
  );
}
