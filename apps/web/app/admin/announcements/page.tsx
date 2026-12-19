'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Field, Note, Pager, Pill, Spinner, usePaged } from '@/components/dash/ui';
import { ApiError, niceDate, post } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type A = { id: string; title: string; audience: string; sentAt: string | null; scheduledAt: string | null; sendEmail: boolean; sendPush: boolean };
const blank = { title: '', message: '', audience: 'ALL', sendEmail: false, sendPush: false, scheduledAt: '' };

export default function Announcements() {
  const l = useLoad<A[]>('/admin/announcements');
  const [f, setF] = useState(blank); const [preview, setPreview] = useState(false);
  const [err, setErr] = useState<{ field?: string; message: string } | null>(null); const [ok, setOk] = useState<string | null>(null);
  const pg = usePaged(l.data);
  async function send() {
    setErr(null); setOk(null);
    if (!confirm(f.scheduledAt ? 'Schedule this announcement?' : 'Send this announcement to the chosen group now?')) return;
    try { await post('/admin/announcements', { ...f, scheduledAt: f.scheduledAt ? new Date(f.scheduledAt).toISOString() : undefined }); setF(blank); setPreview(false); setOk(f.scheduledAt ? 'Scheduled.' : 'Sent.'); await l.reload(); }
    catch (e) { setErr(e instanceof ApiError ? { field: e.field, message: e.message } : { message: 'Could not send.' }); }
  }
  const e = (k: string) => (err?.field === k ? err.message : null);
  return (
    <DashboardShell title="Announcements" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{l.error ?? (err && !err.field ? err.message : null)}</Err><Note>{ok}</Note>
      <section className="panel" style={{ maxWidth: 720 }}>
        <h2>New announcement</h2>
        <Field label="Title" required error={e('title')}><input value={f.title} onChange={(x) => setF({ ...f, title: x.target.value })} /></Field>
        <Field label="Message" required error={e('message')}><textarea rows={4} value={f.message} onChange={(x) => setF({ ...f, message: x.target.value })} /></Field>
        <Field label="Audience" required><select value={f.audience} onChange={(x) => setF({ ...f, audience: x.target.value })}><option value="ALL">Everyone</option><option value="INVESTORS">Investors</option><option value="AGENTS">Agents</option></select></Field>
        <label style={{ display: 'block' }}><input type="checkbox" checked={f.sendEmail} onChange={(x) => setF({ ...f, sendEmail: x.target.checked })} /> Send by email</label>
        <label style={{ display: 'block' }}><input type="checkbox" checked={f.sendPush} onChange={(x) => setF({ ...f, sendPush: x.target.checked })} /> Send by push (investors using the app)</label>
        <Field label="Schedule (optional)" error={e('scheduledAt')}><input type="datetime-local" value={f.scheduledAt} onChange={(x) => setF({ ...f, scheduledAt: x.target.value })} /></Field>
        <div className="toolbar"><button className="btn" onClick={() => setPreview((p) => !p)}>Preview</button><button className="btn btn-gold" onClick={send} disabled={!f.title || !f.message}>{f.scheduledAt ? 'Schedule' : 'Send'}</button></div>
        {preview ? <div className="alert alert-info"><b>{f.title || '(no title)'}</b><div style={{ whiteSpace: 'pre-wrap' }}>{f.message}</div></div> : null}
      </section>
      {l.busy && !l.data ? <Spinner /> : null}
      <section className="panel" style={{ marginTop: 16 }}><h2>Sent and scheduled</h2>
        {l.data?.length === 0 ? <Empty>No announcements yet.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Title</th><th>Audience</th><th>Email</th><th>Push</th><th>Sent</th><th>Status</th></tr></thead><tbody>
            {pg.slice.map((a) => <tr key={a.id}><td>{a.title}</td><td>{a.audience}</td><td>{a.sendEmail ? 'Yes' : 'No'}</td><td>{a.sendPush ? 'Yes' : 'No'}</td><td>{a.sentAt ? niceDate(a.sentAt) : a.scheduledAt ? `Scheduled ${niceDate(a.scheduledAt)}` : '—'}</td><td><Pill text={a.sentAt ? 'SENT' : 'SCHEDULED'} /></td></tr>)}
          </tbody></table></div>
        )}
        <Pager {...pg} />
      </section>
    </DashboardShell>
  );
}
