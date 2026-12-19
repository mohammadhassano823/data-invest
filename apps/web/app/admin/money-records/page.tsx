'use client';
import { Fragment, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Field, Note, Pill, Spinner } from '@/components/dash/ui';
import { download, niceDate, post, rm } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type R = { id: string; reference: string; date: string; type: string; description: string | null; reason: string | null; from: string; to: string; amount: string; linkedType: string | null; linkedId: string | null; createdBy: string; reversedBy: string | null; isReversal: boolean };
const ACCOUNTS = ['INVESTOR_AVAILABLE', 'INVESTOR_RESERVED', 'INVESTOR_INVESTED', 'INVESTOR_MONEY_BANK', 'COMPANY_BANK', 'CAPITAL_IN_BUSINESS', 'AGENT_PAYABLE', 'COMMISSION_COST', 'FEE_INCOME', 'SHARE_MONEY', 'OWNER_MONEY'];
const PER_USER = ['INVESTOR_AVAILABLE', 'INVESTOR_RESERVED', 'INVESTOR_INVESTED', 'AGENT_PAYABLE'];
const TYPES = ['DEPOSIT_APPROVED', 'RESERVE', 'RELEASE', 'INVESTMENT_ACTIVATED', 'PRINCIPAL_SENT_TO_BUSINESS', 'PRINCIPAL_RETURNED_FROM_BUSINESS', 'PROFIT_RECEIVED', 'OWNER_CONTRIBUTION', 'RETURN_PAID', 'PRINCIPAL_RETURNED', 'LOSS_RECORDED', 'WITHDRAWAL_PAID', 'FEE_TRANSFER', 'COMMISSION_APPROVED', 'COMMISSION_PAID', 'SHARE_ISSUED', 'DIVIDEND_PAID', 'CORRECTION', 'REVERSAL'];

export default function MoneyRecords() {
  const [f, setF] = useState({ type: '', account: '', investor: '', from: '', to: '' }); const [page, setPage] = useState(1);
  const qs = `${f.type ? `type=${f.type}&` : ''}${f.account ? `account=${f.account}&` : ''}${f.investor ? `investor=${encodeURIComponent(f.investor)}&` : ''}${f.from ? `from=${f.from}&` : ''}${f.to ? `to=${f.to}&` : ''}`;
  const l = useLoad<{ rows: R[] }>(`/admin/ledger?${qs}page=${page}`);
  const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState<string | null>(null); const [view, setView] = useState<string | null>(null);
  const [c, setC] = useState({ fromType: 'INVESTOR_AVAILABLE', fromEmail: '', toType: 'FEE_INCOME', toEmail: '', amount: '', reason: '' }); const [showC, setShowC] = useState(false);
  const set = (k: keyof typeof f, v: string) => { setF({ ...f, [k]: v }); setPage(1); };

  async function userId(email: string) { const r = await (await import('@/lib/api')).get<{ id: string; userId?: string }[]>(`/admin/investors?search=${encodeURIComponent(email)}`); const m = r[0] as { id: string; userId?: string; email?: string }; return m; }
  async function correct() {
    setErr(null); setOk(null);
    try {
      const ids: Record<string, string | undefined> = {};
      for (const [k, type, email] of [['from', c.fromType, c.fromEmail], ['to', c.toType, c.toEmail]] as const) {
        if (PER_USER.includes(type)) { if (!email) throw new Error('Enter the person\'s email for this account.'); const m = await userId(email); if (!m?.userId) throw new Error(`No investor found for ${email}.`); ids[k] = m.userId; }
      }
      if (!confirm(`Move RM ${c.amount} from ${c.fromType} to ${c.toType}? This is recorded in the audit log.`)) return;
      await post('/admin/ledger/correction', { fromType: c.fromType, fromUserId: ids.from, toType: c.toType, toUserId: ids.to, amount: c.amount, reason: c.reason });
      setOk('Correction posted.'); setShowC(false); await l.reload();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not post.'); }
  }
  async function reverse(r: R) {
    const reason = prompt(`Why reverse ${r.reference}? This puts the money back exactly as it was.`); if (!reason) return;
    try { await post(`/admin/ledger/${r.id}/reverse`, { reason }); setOk('Reversed.'); await l.reload(); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not reverse.'); }
  }
  return (
    <DashboardShell title="Money Records" role="SUPER_ADMIN" nav={adminNav}>
      <div className="toolbar">
        <select value={f.type} onChange={(e) => set('type', e.target.value)} aria-label="Type"><option value="">All types</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        <select value={f.account} onChange={(e) => set('account', e.target.value)} aria-label="Account"><option value="">All accounts</option>{ACCOUNTS.concat('RETURN_POOL').map((t) => <option key={t}>{t}</option>)}</select>
        <input placeholder="Investor email" value={f.investor} onChange={(e) => set('investor', e.target.value)} />
        <input type="date" value={f.from} onChange={(e) => set('from', e.target.value)} aria-label="From" /><input type="date" value={f.to} onChange={(e) => set('to', e.target.value)} aria-label="To" />
        {Object.values(f).some(Boolean) ? <button className="btn" onClick={() => { setF({ type: '', account: '', investor: '', from: '', to: '' }); setPage(1); }}>Clear filters</button> : null}
        <button className="btn" onClick={() => download(`/admin/ledger/export.csv?${qs}`, 'money-records.csv').catch((e) => setErr(e.message))}>Export</button>
        <button className="btn btn-gold" onClick={() => setShowC((s) => !s)}>New correction</button>
      </div>
      <Err>{err ?? l.error}</Err><Note>{ok}</Note>
      {showC ? (
        <section className="panel" style={{ maxWidth: 640, marginBottom: 16 }}>
          <h2>New correction</h2>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>A correction needs a reason. It can never add money to the return pool, and no account can go below zero.</p>
          <Field label="From account" required><select value={c.fromType} onChange={(e) => setC({ ...c, fromType: e.target.value })}>{ACCOUNTS.map((a) => <option key={a}>{a}</option>)}</select></Field>
          {PER_USER.includes(c.fromType) ? <Field label="Person's email" required><input value={c.fromEmail} onChange={(e) => setC({ ...c, fromEmail: e.target.value })} /></Field> : null}
          <Field label="To account" required><select value={c.toType} onChange={(e) => setC({ ...c, toType: e.target.value })}>{ACCOUNTS.map((a) => <option key={a}>{a}</option>)}</select></Field>
          {PER_USER.includes(c.toType) ? <Field label="Person's email" required><input value={c.toEmail} onChange={(e) => setC({ ...c, toEmail: e.target.value })} /></Field> : null}
          <Field label="Amount (RM)" required><input inputMode="decimal" value={c.amount} onChange={(e) => setC({ ...c, amount: e.target.value.replace(/[^0-9.]/g, '') })} /></Field>
          <Field label="Reason" required><textarea rows={3} value={c.reason} onChange={(e) => setC({ ...c, reason: e.target.value })} /></Field>
          <button className="btn btn-gold" onClick={correct} disabled={!c.amount || c.reason.length < 10}>Post correction</button>
        </section>
      ) : null}
      {l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        {l.data?.rows.length === 0 ? <Empty>No money records match.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Date</th><th>Reference</th><th>Type</th><th>From</th><th>To</th><th>Amount</th><th>Linked</th><th>Created by</th><th /></tr></thead><tbody>
            {l.data?.rows.map((r) => (
              <Fragment key={r.id}>
                <tr><td>{niceDate(r.date)}</td><td>{r.reference}{r.reversedBy ? <div style={{ fontSize: 12, color: '#b42318' }}>Reversed by {r.reversedBy}</div> : null}</td><td><Pill text={r.type} /></td><td style={{ maxWidth: 180 }}>{r.from}</td><td style={{ maxWidth: 180 }}>{r.to}</td><td><b>{rm(r.amount)}</b></td><td>{r.linkedType ?? '—'}</td><td>{r.createdBy}</td>
                  <td style={{ whiteSpace: 'nowrap' }}><button className="btn" onClick={() => setView(view === r.id ? null : r.id)}>View</button>{!r.reversedBy && !r.isReversal ? <> <button className="btn" onClick={() => reverse(r)}>Reverse</button></> : null}</td></tr>
                {view === r.id ? <tr key={`${r.id}-v`}><td colSpan={9}><b>{r.description ?? '—'}</b>{r.reason ? <div>Reason: {r.reason}</div> : null}{r.linkedId ? <div style={{ fontSize: 12 }}>Linked record: {r.linkedType} {r.linkedId}</div> : null}</td></tr> : null}
              </Fragment>
            ))}
          </tbody></table></div>
        )}
        <div className="pager"><span>Page {page}</span><button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button className="btn" disabled={(l.data?.rows.length ?? 0) < 20} onClick={() => setPage(page + 1)}>Next</button></div>
      </section>
    </DashboardShell>
  );
}
