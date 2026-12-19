'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Pill, Spinner } from '@/components/dash/ui';
import { get, post, niceDate } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Row = { id: string; investorName: string; legalName: string; country: string; idType: string; idNumberLast4: string; status: string; attempt: number; submittedAt: string };
type Detail = { id: string; legalName: string; dateOfBirth: string; address: string; idType: string; idNumberLast4: string; duplicateIdentity: boolean; duplicateWith: string[]; documents: { type: string; url: string }[] };

export default function AdminKyc() {
  const l = useLoad<Row[]>('/admin/kyc');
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
          <h2>Waiting for a check</h2>
          {l.data?.length === 0 ? <Empty>No identity checks are waiting.</Empty> : (
            <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Name</th><th>ID</th><th>Sent</th><th>Status</th><th /></tr></thead><tbody>
              {l.data?.map((r) => (
                <tr key={r.id}><td>{r.legalName}</td><td>{r.idType} ••••{r.idNumberLast4}</td><td>{niceDate(r.submittedAt)}</td><td><Pill text={r.status} /></td>
                  <td><button className="btn" style={{ padding: '6px 10px' }} onClick={() => view(r.id)}>Open</button></td></tr>
              ))}
            </tbody></table></div>
          )}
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
              </div>
              {open.duplicateIdentity ? <Err>{`This ID number is also used by: ${open.duplicateWith.join(', ')}. It cannot be approved while the other account is verified.`}</Err> : null}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {open.documents.map((d) => <a key={d.type} className="btn" href={d.url} target="_blank" rel="noreferrer">{d.type.replace('_', ' ')}</a>)}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn btn-gold" onClick={() => decide(open.id, 'approve')}>Approve</button>
                <button className="btn" onClick={() => decide(open.id, 'resubmit')}>Ask to send again</button>
                <button className="btn" onClick={() => decide(open.id, 'reject')}>Reject</button>
              </div>
              <small style={{ color: 'var(--muted)' }}>The document links stop working after 2 minutes. Open the check again for a fresh link.</small>
            </>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
