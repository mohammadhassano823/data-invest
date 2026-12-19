'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Err, Note, Pill } from '@/components/dash/ui';
import { api, niceDate, post, rm } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type R = { id: string; month: string; title: string; summary: string; publishedAt: string | null };
export default function AdminReports() {
  const l = useLoad<R[]>('/admin/reports');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const prev = useLoad<Record<string, string | number>>(`/admin/reports/preview/${month}`);
  const [f, setF] = useState({ title: '', summary: '' });
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setOk(null); try { await fn(); setOk(done); await l.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); } };
  return (
    <DashboardShell title="Monthly Reports" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? l.error}</Err><Note>{ok}</Note>
      <div className="grid-2">
        <section className="panel page-stack">
          <h2>Write the report</h2>
          <label className="dform">Month<input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
          {prev.data ? <div className="kv">{Object.entries(prev.data).map(([k, v]) => <div key={k}><span>{k}</span><b>{['activeInvestments', 'investors'].includes(k) ? String(v) : rm(String(v))}</b></div>)}</div> : null}
          <small style={{ color: 'var(--muted)' }}>These figures are taken from the books automatically. You write the explanation. Only say what is true: a published report cannot be edited.</small>
          <form className="dform" onSubmit={(e) => { e.preventDefault(); void run(() => api('PUT', `/admin/reports/${month}`, f), 'Draft saved.'); }}>
            <label>Title<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required /></label>
            <label>What happened this month<textarea rows={7} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} required minLength={10} style={{ font: 'inherit', padding: 10, border: '1.5px solid var(--line)', borderRadius: 10 }} /></label>
            <div style={{ display: 'flex', gap: 8 }}><button className="btn">Save draft</button>
              <button type="button" className="btn btn-gold" onClick={() => { if (confirm('Publish this report to every investor? It cannot be changed afterwards.')) void run(() => post(`/admin/reports/${month}/publish`), 'Published and investors notified.'); }}>Publish</button></div>
          </form>
        </section>
        <section className="panel">
          <h2>Reports</h2>
          {l.data?.map((r) => <div key={r.id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0' }}><b>{r.title}</b> <Pill text={r.publishedAt ? 'PUBLISHED' : 'DRAFT'} /><div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.month}{r.publishedAt ? ` · ${niceDate(r.publishedAt)}` : ''}</div></div>)}
        </section>
      </div>
    </DashboardShell>
  );
}
