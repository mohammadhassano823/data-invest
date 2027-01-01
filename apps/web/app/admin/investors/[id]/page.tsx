'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import LossForm from '@/components/dash/LossForm';
import StatementPanel from '@/components/dash/StatementPanel';
import { Err, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, post, rm } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Line = { id: string; reference: string; planName: string; status: string; invested: string; maturityDate: string; profitReceived: string; profitPending: string; loss: string; netResult: string; projectedFinal: string };
type D = {
  id: string; name: string; email: string; phone: string; country: string; address: string | null; dateOfBirth: string | null; kycStatus: string; status: string; agent: string | null; joined: string;
  identity: { type: string; last4: string; legalName: string } | null; wallet: { available: string; reserved: string };
  totals: { invested: string; profitReceived: string; profitPending: string; loss: string; netResult: string; netIsLoss: boolean };
  bankAccounts: { id: string; bankName: string; holderName: string; accountNumber: string; status: string }[]; investments: Line[];
};

export default function InvestorDetail() {
  const { id } = useParams<{ id: string }>();
  const d = useLoad<D>(`/admin/investors/${id}`);
  const [shown, setShown] = useState<Record<string, string>>({});
  const [lossFor, setLossFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const x = d.data;
  const [msg, setMsg] = useState({ subject: 'Account to pay into', message: '' });
  const [msgState, setMsgState] = useState<string | null>(null);
  async function sendMsg(e: React.FormEvent) {
    e.preventDefault(); setMsgState(null);
    try { await post('/admin/tickets/new', { userId: id, subject: msg.subject, message: msg.message }); setMsg({ subject: 'Account to pay into', message: '' }); setMsgState('Sent. The investor has been notified.'); }
    catch (err) { setMsgState(err instanceof Error ? err.message : 'Could not send.'); }
  }

  async function reveal(bankId: string) {
    if (!confirm('Show the full bank account number? This is written to the audit log with your name.')) return;
    try { const r = await post<{ accountNumber: string }>(`/admin/investors/${id}/bank-accounts/${bankId}/reveal`); setShown((o) => ({ ...o, [bankId]: r.accountNumber })); } catch (e) { setError(e instanceof Error ? e.message : 'Could not show.'); }
  }
  return (
    <DashboardShell title={x?.name ?? 'Investor'} role="SUPER_ADMIN" nav={adminNav}>
      <Link href="/admin/investors">← All investors</Link>
      <Err>{error ?? d.error}</Err>
      {d.busy && !x ? <Spinner /> : null}
      {x ? (
        <div className="page-stack" style={{ marginTop: 14 }}>
          <div className="cards c4">
            <div className="kpi t-blue"><div><b>{rm(x.totals.invested)}</b><span>Invested</span></div></div>
            <div className="kpi t-mint"><div><b className="gain">{rm(x.totals.profitReceived)}</b><span>Profit received</span></div></div>
            <div className="kpi t-sand"><div><b className={Number(x.totals.loss) > 0 ? 'lossc' : ''}>{rm(x.totals.loss)}</b><span>Loss</span></div></div>
            <div className="kpi t-sky"><div><b className={x.totals.netIsLoss ? 'lossc' : 'gain'}>{x.totals.netIsLoss ? '−' : ''}{rm(x.totals.netResult)}</b><span>Net result</span></div></div>
          </div>
          <div className="grid-2">
            <section className="panel">
              <h2>Personal details</h2>
              <div className="kv">
                <div><span>Name</span><b>{x.name}</b></div><div><span>Email</span><b>{x.email}</b></div><div><span>Phone</span><b>{x.phone}</b></div>
                <div><span>Country</span><b>{x.country}</b></div><div><span>Address</span><b>{x.address ?? '—'}</b></div><div><span>Date of birth</span><b>{x.dateOfBirth ?? '—'}</b></div>
                <div><span>Identity</span><b>{x.identity ? `${x.identity.type} ••••${x.identity.last4}` : '—'}</b></div><div><span>Identity check</span><Pill text={x.kycStatus} /></div>
                <div><span>Agent</span><b>{x.agent ?? '—'}</b></div><div><span>Joined</span><b>{x.joined}</b></div>
                <div><span>Wallet available</span><b>{rm(x.wallet.available)}</b></div><div><span>On hold</span><b>{rm(x.wallet.reserved)}</b></div>
              </div>
            </section>
            <section className="panel">
              <h2>Send a private message</h2>
              <form className="dform" onSubmit={sendMsg}>
                <label>Subject<input value={msg.subject} onChange={(e) => setMsg({ ...msg, subject: e.target.value })} required minLength={3} /></label>
                <label>Message<textarea rows={4} value={msg.message} onChange={(e) => setMsg({ ...msg, message: e.target.value })} required minLength={2} placeholder="For example: please send your money to this account…" /></label>
                {msgState ? <div className="form-note">{msgState}</div> : null}
                <button className="btn btn-gold" type="submit">Send message</button>
              </form>
              <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Only this investor can read it. They see it under Messages.</div>
            </section>
            <section className="panel">
              <h2>Bank accounts</h2>
              {x.bankAccounts.length === 0 ? <p style={{ color: 'var(--muted)' }}>None added.</p> : x.bankAccounts.map((b) => (
                <div key={b.id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0' }}>
                  <b>{b.bankName}</b> <Pill text={b.status} />
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>{b.holderName}</div>
                  <div style={{ fontFamily: 'monospace', fontSize: 15 }}>{shown[b.id] ?? b.accountNumber} {shown[b.id] ? null : <button className="btn" style={{ padding: '3px 10px', marginLeft: 8 }} onClick={() => reveal(b.id)}>Show full number</button>}</div>
                </div>
              ))}
            </section>
          </div>
          <section className="panel">
            <h2>Investments</h2>
            <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Plan</th><th>Status</th><th>Invested</th><th>Profit received</th><th>Pending</th><th>Loss</th><th>Net</th><th>Paid on</th><th /></tr></thead><tbody>
              {x.investments.map((i) => (
                <tr key={i.id}><td>{i.planName}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{i.reference}</div></td><td><Pill text={i.status} /></td><td>{rm(i.invested)}</td><td className="gain">{rm(i.profitReceived)}</td><td>{rm(i.profitPending)}</td>
                  <td className={Number(i.loss) > 0 ? 'lossc' : ''}>{rm(i.loss)}</td><td className={Number(i.netResult) < 0 ? 'lossc' : 'gain'}>{Number(i.netResult) < 0 ? '−' : ''}{rm(Math.abs(Number(i.netResult)))}</td><td>{niceDate(i.maturityDate)}</td>
                  <td>{['ACTIVE', 'MATURED', 'RETURN_PROCESSING'].includes(i.status) ? <button className="btn" style={{ padding: '5px 10px' }} onClick={() => setLossFor(lossFor === i.id ? null : i.id)}>Record loss</button> : null}</td></tr>
              ))}
            </tbody></table></div>
            {lossFor ? <div style={{ marginTop: 14 }}><LossForm target={{ kind: 'investment', id: lossFor }} onDone={() => { void d.reload(); setLossFor(null); }} /></div> : null}
          </section>
          <StatementPanel path={`/admin/investors/${id}/statement`} />
        </div>
      ) : null}
    </DashboardShell>
  );
}
