'use client';
import { useRef, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Alerts, Empty, Err, Field, Note, Pill, Spinner } from '@/components/dash/ui';
import { api, get, niceDate, post } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Doc = { id: string; type: string; status: string; expiresOn: string | null; note: string | null; createdAt: string; reviewedBy: string | null; expiringSoon: boolean; expired: boolean };
type C = { required: string[]; missing: string[]; realMoneySwitchedOn: boolean; realMoneyOpen: boolean; testMode: boolean; documents: Doc[] };
const LABEL = (t: string) => t.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());

export default function Compliance() {
  const l = useLoad<C>('/admin/compliance');
  const fileRef = useRef<HTMLInputElement>(null);
  const [type, setType] = useState('COMPANY_REGISTRATION'); const [exp, setExp] = useState(''); const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState<string | null>(null);
  async function up() {
    setErr(null); setOk(null); const file = fileRef.current?.files?.[0]; if (!file) { setErr('Please choose the file.'); return; }
    const fd = new FormData(); fd.append('file', file); fd.append('type', type); if (exp) fd.append('expiresOn', exp); if (note) fd.append('note', note);
    try { await api('POST', '/admin/compliance', undefined, { form: fd }); setOk('Uploaded. Review it, then approve or reject.'); if (fileRef.current) fileRef.current.value = ''; setNote(''); await l.reload(); } catch (e) { setErr(e instanceof Error ? e.message : 'Upload failed.'); }
  }
  async function decide(d: Doc, approve: boolean) {
    let n: string | undefined;
    if (!approve) { n = prompt('Why is this document rejected?') ?? undefined; if (!n) return; } else if (!confirm('Approve this document?')) return;
    try { await post(`/admin/compliance/${d.id}/${approve ? 'approve' : 'reject'}`, { note: n }); await l.reload(); } catch (e) { setErr(e instanceof Error ? e.message : 'Failed.'); }
  }
  async function view(d: Doc) { try { window.open((await get<{ url: string }>(`/admin/compliance/${d.id}/file`)).url, '_blank'); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not open.'); } }
  const c = l.data;
  return (
    <DashboardShell title="Compliance" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{err ?? l.error}</Err><Note>{ok}</Note>{l.busy && !c ? <Spinner /> : null}
      {c ? <Alerts items={[
        { level: c.realMoneyOpen ? 'info' : 'warn', text: c.testMode ? 'Test mode is on: money screens are open for testing only.' : c.realMoneyOpen ? 'Real-money mode is ON and every required document is approved.' : c.realMoneySwitchedOn ? 'Real-money mode is switched on, but required documents are missing or ended, so money screens stay closed.' : 'Real-money mode is OFF. Only the developer can switch it on, after written legal proof.' },
        ...(c.missing.length ? [{ level: 'bad' as const, text: `Still missing or not approved: ${c.missing.map(LABEL).join(', ')}.` }] : []),
      ]} /> : null}
      <div className="grid-2">
        <section className="panel">
          <h2>Upload a document</h2>
          <Field label="Document type" required><select value={type} onChange={(e) => setType(e.target.value)}>{(c?.required ?? []).map((t) => <option key={t} value={t}>{LABEL(t)}</option>)}</select></Field>
          <Field label="File (PDF, JPG or PNG)" required><input ref={fileRef} type="file" accept="application/pdf,image/png,image/jpeg" /></Field>
          <Field label="Expiry date"><input type="date" value={exp} onChange={(e) => setExp(e.target.value)} /></Field>
          <Field label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <button className="btn btn-gold" onClick={up}>Upload</button>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>If a document ends, new deposits and investments stop. Existing investments can still be settled and withdrawn.</p>
        </section>
        <section className="panel">
          <h2>Documents</h2>{c?.documents.length === 0 ? <Empty>No documents uploaded.</Empty> : null}
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Type</th><th>Status</th><th>Expires</th><th>Reviewed by</th><th /></tr></thead><tbody>
            {c?.documents.map((d) => <tr key={d.id}><td>{LABEL(d.type)}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{d.note}</div></td><td><Pill text={d.expired ? 'EXPIRED' : d.status} />{d.expiringSoon ? <div style={{ fontSize: 12, color: '#7a4b00' }}>Ends within 30 days</div> : null}</td><td>{d.expiresOn ? niceDate(d.expiresOn) : '—'}</td><td>{d.reviewedBy ?? '—'}</td>
              <td style={{ whiteSpace: 'nowrap' }}><button className="btn" onClick={() => view(d)}>View file</button>{d.status === 'PENDING' ? <> <button className="btn btn-gold" onClick={() => decide(d, true)}>Approve</button> <button className="btn" onClick={() => decide(d, false)}>Reject</button></> : null}</td></tr>)}
          </tbody></table></div>
        </section>
      </div>
    </DashboardShell>
  );
}
