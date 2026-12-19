'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pager, Pill, Spinner, usePaged } from '@/components/dash/ui';
import { get, niceDate, post } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type T = { id: string; reference: string; subject: string; category: string; status: string; dueBy: string | null; overdue: boolean; email: string; updatedAt: string };
type Th = T & { from: { email: string; role: string }; messages: { id: string; fromAdmin: boolean; message: string; createdAt: string }[] };

export default function AdminSupport() {
  const [cat, setCat] = useState('');
  const l = useLoad<T[]>(`/admin/tickets${cat ? `?category=${cat}` : ''}`);
  const [open, setOpen] = useState<Th | null>(null);
  const [search, setSearch] = useState('');
  const shown = (l.data ?? []).filter((t) => !search.trim() || `${t.subject} ${t.email} ${t.reference}`.toLowerCase().includes(search.trim().toLowerCase()));
  const pg = usePaged(shown);
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setOk(null); try { await fn(); setOk(done); await l.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); } };
  const load = async (id: string) => setOpen(await get(`/admin/tickets/${id}`));
  return (
    <DashboardShell title="Support & Complaints" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? l.error}</Err><Note>{ok}</Note>{l.busy && !l.data ? <Spinner /> : null}
      <div style={{ marginBottom: 12 }}><select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All open</option><option value="COMPLAINT">Complaints only</option><option value="SUPPORT">Questions only</option></select> <input type="search" aria-label="Search" placeholder="Search subject, email or reference" value={search} onChange={(e) => setSearch(e.target.value)} style={{ marginLeft: 8, minWidth: 260 }} /></div>
      <div className="grid-2">
        <section className="panel">
          {l.data && shown.length === 0 ? <Empty>{search ? 'Nothing matches your search.' : 'Nothing open.'}</Empty> : pg.slice.map((t) => (
            <div key={t.id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0', cursor: 'pointer' }} onClick={() => load(t.id)}>
              <b>{t.subject}</b> <Pill text={t.status} /> {t.category === 'COMPLAINT' ? <Pill text="COMPLAINT" /> : null} {t.overdue ? <span className="lossc"> OVERDUE</span> : null}
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{t.email} · {t.reference} · {niceDate(t.updatedAt)}{t.dueBy ? ` · reply by ${niceDate(t.dueBy)}` : ''}</div>
            </div>
          ))}
          <Pager {...pg} />
        </section>
        <section className="panel">
          {!open ? <Empty>Choose a request.</Empty> : (
            <>
              <h2>{open.subject}</h2><small style={{ color: 'var(--muted)' }}>{open.from.email} ({open.from.role}) · {open.reference}</small>
              {open.messages.map((m) => <div key={m.id} style={{ margin: '8px 0', padding: 10, borderRadius: 10, background: m.fromAdmin ? '#f0f6ff' : '#f8fafc' }}><small style={{ color: 'var(--muted)' }}>{m.fromAdmin ? 'You' : 'Customer'} · {niceDate(m.createdAt)}</small><div>{m.message}</div></div>)}
              {open.status !== 'CLOSED' ? (
                <form className="dform" onSubmit={(e) => { e.preventDefault(); void run(async () => { await post(`/admin/tickets/${open.id}/reply`, { message: reply }); setReply(''); await load(open.id); }, 'Reply sent.'); }}>
                  <label>Your reply<textarea rows={4} value={reply} onChange={(e) => setReply(e.target.value)} required style={{ font: 'inherit', padding: 10, border: '1.5px solid var(--line)', borderRadius: 10 }} /></label>
                  <div style={{ display: 'flex', gap: 8 }}><button className="btn btn-gold">Send reply</button><button type="button" className="btn" onClick={() => run(async () => { await post(`/admin/tickets/${open.id}/close`); setOpen(null); }, 'Closed.')}>Close</button></div>
                </form>
              ) : <small>Closed.</small>}
            </>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
