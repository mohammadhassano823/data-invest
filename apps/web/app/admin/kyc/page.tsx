'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pager, Pill, Spinner, usePaged } from '@/components/dash/ui';
import { get, post, niceDate } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Row = { id: string; investorName: string; legalName: string; country: string; idType: string; idNumberLast4: string; status: string; attempt: number; submittedAt: string };
type Detail = { status: string; attempt: number; country: string; signupName: string; nameMatchesSignup: boolean; decisionNote: string | null; earlier: { attempt: number; status: string; note: string | null; decidedAt: string | null; submittedAt: string }[]; id: string; legalName: string; dateOfBirth: string; address: string; idType: string; idNumberLast4: string; duplicateIdentity: boolean; duplicateWith: string[]; documents: { type: string; mimeType?: string; url: string }[] };
const TABS: [string, string][] = [['', 'Waiting'], ['APPROVED', 'Approved'], ['REJECTED', 'Rejected'], ['RESUBMISSION_REQUIRED', 'Sent back']];

export default function AdminKyc() {
  const [tab, setTab] = useState('');
  const [q, setQ] = useState('');
  const l = useLoad<Row[]>(`/admin/kyc${tab ? `?status=${tab}` : ''}`);
  const rows = (l.data ?? []).filter((r) => !q || `${r.legalName} ${r.investorName}`.toLowerCase().includes(q.toLowerCase()));
  const pg = usePaged(rows);
  const [zoom, setZoom] = useState<string | null>(null);
  const [open, setOpen] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function view(id: string) { setError(null); try { setOpen(await get<Detail>(`/admin/kyc/${id}`)); } catch (e) { setError(e instanceof Error ? e.message : 'Could not open.'); } }
  async function decide(id: string, action: 'approve' | 'reject' | 'resubmit') {
    setError(null);
    let note: string | undefined;
    if (action !== 'approve') { note = prompt(action === 'reject' ? 'Why is this not approved? The investor will see this.' : 'What should the investor send again?') ?? undefined; if (!note) return; }
    try { await post(`/admin/kyc/${id}/${action}`, { note }); setOpen(null); await l.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); }
  }
  return (
    <DashboardShell title="Identity Checks" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? l.error}</Err>
      {l.busy && !l.data ? <Spinner /> : null}
      <div className="grid-2">
        <section className="panel">
          <div className="toolbar">{TABS.map(([k, n]) => <button key={k} className={`btn ${tab === k ? 'btn-gold' : ''}`} onClick={() => { setTab(k); setOpen(null); }}>{n}</button>)}<input placeholder="Search name" value={q} onChange={(e) => setQ(e.target.value)} />{q ? <button className="btn" onClick={() => setQ('')}>Clear filters</button> : null}</div>
          {l.data && rows.length === 0 ? <Empty>Nothing here.</Empty> : (
            <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Name</th><th>ID</th><th>Sent</th><th>Status</th><th /></tr></thead><tbody>
              {pg.slice.map((r) => (
                <tr key={r.id}><td>{r.legalName}</td><td>{r.idType} ••••{r.idNumberLast4}</td><td>{niceDate(r.submittedAt)}</td><td><Pill text={r.status} /></td>
                  <td><button className="btn" style={{ padding: '6px 10px' }} onClick={() => view(r.id)}>Open</button></td></tr>
              ))}
            </tbody></table></div>
          )}
          <Pager {...pg} />
        </section>
        <section className="panel page-stack">
          <h2>Details</h2>
          {!open ? <Empty>Open a check to see the documents.</Empty> : (
            <>
              <div className="kv">
                <div><span>Name</span><b>{open.legalName}</b></div>
                <div><span>Date of birth</span><b>{open.dateOfBirth}</b></div>
                <div><span>ID</span><b>{open.idType} ••••{open.idNumberLast4}</b></div>
                <div><span>Address</span><b>{open.address}</b></div>
                <div><span>Country</span><b>{open.country}</b></div>
                <div><span>Name used at sign-up</span><b>{open.signupName}</b></div>
                <div><span>Attempt</span><b>{open.attempt}</b></div>
              </div>
              {!open.nameMatchesSignup ? <Err>{`The name on the ID ("${open.legalName}") is different from the sign-up name ("${open.signupName}"). Check the documents carefully.`}</Err> : null}
              {open.earlier.length ? <div><b>Earlier checks of this person</b>{open.earlier.map((e) => <div key={e.attempt} style={{ fontSize: 13, color: 'var(--muted)' }}>Attempt {e.attempt} · {e.status.replace(/_/g, ' ')} · sent {niceDate(e.submittedAt)}{e.note ? ` · "${e.note}"` : ''}</div>)}</div> : null}
              {open.decisionNote ? <div style={{ fontSize: 13 }}>Decision note: <b>{open.decisionNote}</b></div> : null}
              {open.duplicateIdentity ? <Err>{`This ID number is also used by: ${open.duplicateWith.join(', ')}. It cannot be approved while the other account is verified.`}</Err> : null}
              <div className="docs-grid">
                {open.documents.map((d) => (
                  <figure key={d.type} style={{ margin: 0 }}>
                    {(d.mimeType ?? '').startsWith('image/') || !d.mimeType ? <img src={d.url} alt={d.type} onClick={() => setZoom(d.url)} style={{ width: '100%', maxHeight: 190, objectFit: 'contain', background: '#f3f5fa', borderRadius: 8, cursor: 'zoom-in' }} /> : <a className="btn" href={d.url} target="_blank" rel="noreferrer">Open PDF</a>}
                    <figcaption style={{ fontSize: 12, color: 'var(--muted)' }}>{d.type.replace('_', ' ')} · click to enlarge</figcaption>
                  </figure>
                ))}
              </div>
              {['SUBMITTED', 'UNDER_REVIEW'].includes(open.status) ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn btn-gold" onClick={() => decide(open.id, 'approve')}>Approve</button>
                <button className="btn" onClick={() => decide(open.id, 'resubmit')}>Ask to send again</button>
                <button className="btn" onClick={() => decide(open.id, 'reject')}>Reject</button>
              </div> : <Pill text={open.status} />}
              <small style={{ color: 'var(--muted)' }}>The document links stop working after 2 minutes. Open the check again for a fresh link.</small>
            </>
          )}
        </section>
      </div>
      {zoom ? <div className="modal-back" role="dialog" aria-label="Document" onClick={() => setZoom(null)}><img src={zoom} alt="Document" style={{ maxWidth: '92vw', maxHeight: '92vh', background: '#fff', borderRadius: 8 }} /></div> : null}
    </DashboardShell>
  );
}
