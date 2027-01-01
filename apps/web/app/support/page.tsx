'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pill, Spinner } from '@/components/dash/ui';
import { get, niceDate, post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { adminNav, agentNav, investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type T = { id: string; reference: string; subject: string; category: string; status: string; dueBy: string | null; overdue: boolean; updatedAt: string };
type Th = T & { messages: { id: string; fromAdmin: boolean; message: string; createdAt: string }[] };

export default function Support() {
  const { me } = useAuth();
  const role = me?.role ?? 'INVESTOR';
  const nav = role === 'AGENT' ? agentNav : role === 'INVESTOR' ? investorNav : adminNav;
  const l = useLoad<T[]>('/support/tickets');
  const [f, setF] = useState({ category: 'SUPPORT', subject: '', message: '' });
  const [open, setOpen] = useState<Th | null>(null);
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => { setError(null); setOk(null); try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not send.'); } };

  return (
    <DashboardShell title="Help & Complaints" role={role === 'AUDITOR' ? 'SUPER_ADMIN' : role} nav={nav}>
      <Err>{error ?? l.error}</Err><Note>{ok}</Note>{l.busy && !l.data ? <Spinner /> : null}
      <div className="grid-2">
        <section className="panel page-stack">
          <h2>Ask for help or make a complaint</h2>
          <form className="dform" onSubmit={(e) => { e.preventDefault(); void run(async () => { const r = await post('/support/tickets', f); setOk(r.message); setF({ ...f, subject: '', message: '' }); await l.reload(); }); }}>
            <label>What is this<select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="SUPPORT">A question or problem</option><option value="COMPLAINT">A complaint</option></select></label>
            <label>Subject<input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} minLength={3} required /></label>
            <label>Tell us what happened<textarea rows={5} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} minLength={5} required style={{ font: 'inherit', padding: 10, border: '1.5px solid var(--line)', borderRadius: 10 }} /></label>
            <button className="btn btn-gold">Send</button>
          </form>
          <small style={{ color: 'var(--muted)' }}>Never write your password or a full card or bank number here. A complaint gets a reference number and a reply deadline.</small>
        </section>
        <section className="panel">
          <h2>Your requests</h2>
          {l.data?.length === 0 ? <Empty>Nothing yet.</Empty> : l.data?.map((t) => (
            <div key={t.id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0', cursor: 'pointer' }} onClick={async () => { setReply(''); setOpen(await get(`/support/tickets/${t.id}`)); }}>
              <b>{t.subject}</b> <Pill text={t.status} /> {t.category === 'COMPLAINT' ? <Pill text="COMPLAINT" /> : null}
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{t.reference} · {niceDate(t.updatedAt)}{t.dueBy ? ` · we reply by ${niceDate(t.dueBy)}` : ''}</div>
            </div>
          ))}
          {open ? (
            <div style={{ marginTop: 14, borderTop: '2px solid var(--line)', paddingTop: 12 }}>
              <b>{open.reference}</b>
              {open.messages.map((m) => <div key={m.id} style={{ margin: '8px 0', padding: 10, borderRadius: 10, background: m.fromAdmin ? '#f0f6ff' : '#f8fafc' }}><small style={{ color: 'var(--muted)' }}>{m.fromAdmin ? 'DataNexaPro' : 'You'} · {niceDate(m.createdAt)}</small><div>{m.message}</div></div>)}
              {open.status !== 'CLOSED' ? (
                <form className="dform" onSubmit={(e) => { e.preventDefault(); void run(async () => { await post(`/support/tickets/${open.id}/messages`, { message: reply }); setOpen(await get(`/support/tickets/${open.id}`)); setReply(''); await l.reload(); }); }}>
                  <label>Reply<input value={reply} onChange={(e) => setReply(e.target.value)} minLength={2} required /></label><button className="btn">Send reply</button>
                </form>
              ) : <small>This conversation is closed.</small>}
            </div>
          ) : null}
        </section>
      </div>
    </DashboardShell>
  );
}
