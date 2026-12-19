'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Field, Note, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, post } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type D = { id: string; type: string; version: number; title: string; status: string; publishedAt: string | null; accepted: number; text: string };
const TYPES = ['TERMS', 'PRIVACY', 'RISK_DISCLOSURE', 'INVESTOR_AGREEMENT'];

export default function Legal() {
  const l = useLoad<D[]>('/admin/legal');
  const [f, setF] = useState({ type: 'TERMS', title: '', text: '' });
  const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState<string | null>(null); const [view, setView] = useState<D | null>(null);
  async function draft() { setErr(null); setOk(null); try { await post('/admin/legal', f); setOk('Draft saved. Publish it when the text is approved.'); await l.reload(); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save.'); } }
  async function publish(d: D) {
    if (!confirm(`Publish ${d.title} version ${d.version}? It will be locked and cannot be edited. Every user must accept it before their next money request.`)) return;
    try { await post(`/admin/legal/${d.id}/publish`); await l.reload(); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not publish.'); }
  }
  return (
    <DashboardShell title="Legal Documents" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{err ?? l.error}</Err><Note>{ok}</Note>
      <div className="grid-2">
        <section className="panel">
          <h2>New version</h2>
          <Field label="Document" required><select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Title" required><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Text (leave a blank line between paragraphs)" required><textarea rows={14} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></Field>
          <button className="btn btn-gold" onClick={draft} disabled={!f.title || f.text.length < 20}>Save draft</button>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>Only the approved legal text from the client's lawyer should be published. A published version is locked; to change it you create a new version.</p>
        </section>
        <section className="panel">
          <h2>Versions</h2>{l.busy && !l.data ? <Spinner /> : null}{l.data?.length === 0 ? <Empty>Nothing yet. Registration stays closed until the Terms, Privacy and Risk documents are published.</Empty> : null}
          {l.data?.map((d) => (
            <div key={d.id} style={{ padding: '10px 0', borderTop: '1px solid var(--line)' }}>
              <b>{d.type.replace(/_/g, ' ')} v{d.version}</b> · {d.title} <Pill text={d.status} />
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>{d.publishedAt ? `Published ${niceDate(d.publishedAt)} · accepted by ${d.accepted}` : 'Not published'}</div>
              <div className="toolbar"><button className="btn" onClick={() => setView(view?.id === d.id ? null : d)}>{view?.id === d.id ? 'Hide text' : 'View text'}</button>
                {d.status !== 'PUBLISHED' ? <><button className="btn" onClick={() => setF({ type: d.type, title: d.title, text: d.text })}>Edit as draft</button><button className="btn btn-gold" onClick={() => publish(d)}>Publish</button></> : null}</div>
              {view?.id === d.id ? <p style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{d.text}</p> : null}
            </div>
          ))}
        </section>
      </div>
    </DashboardShell>
  );
}
