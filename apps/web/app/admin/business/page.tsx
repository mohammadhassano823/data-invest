'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Field, Note, Pager, Pill, Spinner, usePaged } from '@/components/dash/ui';
import { get, niceDate, post, rm, upload } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Tot = { income: string; expenses: string; losses: string; net: string; netIsLoss: boolean };
type Unit = { id: string; name: string; mode: string; description: string; location: string; website: string; active: boolean; total: Tot; months: ({ month: string; categories: Record<string, string> } & Tot)[] };
type Sum = { units: Unit[]; total: Tot; monthKeys: string[]; note: string };
type Entry = { id: string; reference: string; unit: string; mode: string; kind: string; category: string; description: string; amount: string; entryDate: string; isReversal: boolean; reversed: boolean; reason: string | null };
const Net = ({ t }: { t: Tot }) => <b className={t.netIsLoss ? 'lossc' : 'gain'}>{t.netIsLoss ? '−' : ''}{rm(t.net.replace('-', ''))}</b>;
const CATS: Record<string, string[]> = { INCOME: ['Server rack rent', 'Pay-per-bandwidth (extra traffic)', 'Backend support (monitoring, recovery)', 'Other income'], EXPENSE: ['Power / electricity', 'Maintenance', 'Internet lines', 'Staff', 'Equipment', 'Building rent', 'Insurance', 'Other cost'], LOSS: ['Equipment written off', 'Customer did not pay', 'Outage compensation', 'Other loss'] };

export default function BusinessAccounts() {
  const sum = useLoad<Sum>('/admin/business/summary');
  const [q, setQ] = useState({ unitId: '', month: '', kind: '' });
  const ent = useLoad<Entry[]>(`/admin/business/entries?unitId=${q.unitId}&month=${q.month}&kind=${q.kind}`);
  const pg = usePaged(ent.data ?? []);
  const [u, setU] = useState({ name: '', mode: 'OFFLINE', description: '', location: '', website: '' });
  const [e, setE] = useState({ unitId: '', kind: 'INCOME', category: 'Server rack rent', description: '', amount: '', entryDate: new Date().toISOString().slice(0, 10), file: null as File | null });
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setOk(null); try { await fn(); setOk(done); await Promise.all([sum.reload(), ent.reload()]); } catch (x) { setError(x instanceof Error ? x.message : 'Could not save.'); } };
  const s = sum.data;
  const unitId = e.unitId || s?.units.find((x) => x.active)?.id || '';

  return (
    <DashboardShell title="Business Accounts" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? sum.error}</Err><Note>{ok}</Note>{sum.busy && !s ? <Spinner /> : null}
      <p style={{ color: 'var(--muted)', marginTop: 0 }}>The real books of the business, one unit at a time. Profit = income − costs − losses. Every line needs a proof file. Lines are never changed or deleted: a mistake is cancelled and entered again.</p>

      {s ? <section className="panel" style={{ marginBottom: 16 }}>
        <h2>All units together (last {s.monthKeys.length} months shown below)</h2>
        <div className="kv"><div><span>Income</span><b>{rm(s.total.income)}</b></div><div><span>Costs</span><b>{rm(s.total.expenses)}</b></div><div><span>Losses</span><b className="lossc">{rm(s.total.losses)}</b></div><div className="total"><span>Net profit or loss</span><Net t={s.total} /></div></div>
      </section> : null}

      {s?.units.length === 0 ? <Empty>No business unit yet. Add the first one below (for example your main business).</Empty> : s?.units.map((x) => (
        <section className="panel" key={x.id} style={{ marginBottom: 16 }}>
          <h2>{x.name} <Pill text={x.mode} /> {!x.active ? <Pill text="INACTIVE" /> : null}</h2>
          <small style={{ color: 'var(--muted)' }}>{[x.location, x.website, x.description].filter(Boolean).join(' · ')}</small>
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Month</th><th>Income</th><th>Costs</th><th>Losses</th><th>Net</th></tr></thead><tbody>
            {x.months.map((m) => <tr key={m.month}><td>{m.month}</td><td>{rm(m.income)}</td><td>{rm(m.expenses)}</td><td>{rm(m.losses)}</td><td><Net t={m} /></td></tr>)}
            <tr><td><b>Since the start</b></td><td><b>{rm(x.total.income)}</b></td><td><b>{rm(x.total.expenses)}</b></td><td><b>{rm(x.total.losses)}</b></td><td><Net t={x.total} /></td></tr>
          </tbody></table></div>
        </section>
      ))}

      <div className="grid-2">
        <section className="panel page-stack">
          <h2>Add a business unit</h2>
          <Field label="Name" required><input value={u.name} onChange={(x) => setU({ ...u, name: x.target.value })} placeholder="Business name, Kuala Lumpur" /></Field>
          <Field label="Type" required><select value={u.mode} onChange={(x) => setU({ ...u, mode: x.target.value })}><option value="OFFLINE">Offline (a physical place)</option><option value="ONLINE">Online (hosting, cloud, services)</option></select></Field>
          <Field label="What it does"><textarea rows={2} value={u.description} onChange={(x) => setU({ ...u, description: x.target.value })} /></Field>
          <Field label="Location"><input value={u.location} onChange={(x) => setU({ ...u, location: x.target.value })} /></Field>
          <Field label="Website"><input value={u.website} onChange={(x) => setU({ ...u, website: x.target.value })} /></Field>
          <button className="btn btn-gold" disabled={u.name.length < 2} onClick={() => run(async () => { await post('/admin/business/units', u); setU({ name: '', mode: 'OFFLINE', description: '', location: '', website: '' }); }, 'Business unit added.')}>Add unit</button>
        </section>

        <section className="panel page-stack">
          <h2>Record income, a cost or a loss</h2>
          <Field label="Business unit" required><select value={unitId} onChange={(x) => setE({ ...e, unitId: x.target.value })}>{s?.units.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Field label="What is it" required><select value={e.kind} onChange={(x) => setE({ ...e, kind: x.target.value, category: CATS[x.target.value]![0]! })}><option value="INCOME">Income (money received)</option><option value="EXPENSE">Cost (money paid out)</option><option value="LOSS">Loss (money lost or written off)</option></select></Field>
          <Field label="Category" required><select value={e.category} onChange={(x) => setE({ ...e, category: x.target.value })}>{CATS[e.kind]!.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Amount (RM)" required><input inputMode="decimal" value={e.amount} onChange={(x) => setE({ ...e, amount: x.target.value.replace(/[^0-9.]/g, '') })} /></Field>
          <Field label="Date" required><input type="date" value={e.entryDate} max={new Date().toISOString().slice(0, 10)} onChange={(x) => setE({ ...e, entryDate: x.target.value })} /></Field>
          <Field label="Details (who paid or who was paid, for what)" required><textarea rows={2} value={e.description} onChange={(x) => setE({ ...e, description: x.target.value })} /></Field>
          <Field label="Proof (invoice, bill or bank statement)" required><input type="file" accept="image/*,application/pdf" onChange={(x) => setE({ ...e, file: x.target.files?.[0] ?? null })} /></Field>
          <button className="btn btn-gold" disabled={!unitId || !e.amount || e.description.length < 5 || !e.file} onClick={() => run(async () => {
            const key = (await upload<{ key: string }>('/admin/proofs', e.file!)).key;
            await post('/admin/business/entries', { unitId, kind: e.kind, category: e.category, description: e.description, amount: e.amount, entryDate: e.entryDate, proofKey: key }, true);
            setE({ ...e, amount: '', description: '', file: null });
          }, 'Recorded.')}>Record</button>
        </section>
      </div>

      <section className="panel" style={{ marginTop: 16 }}>
        <h2>All lines</h2>
        <div className="toolbar">
          <select aria-label="Unit" value={q.unitId} onChange={(x) => setQ({ ...q, unitId: x.target.value })}><option value="">All units</option>{s?.units.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <select aria-label="Type" value={q.kind} onChange={(x) => setQ({ ...q, kind: x.target.value })}><option value="">Income, costs and losses</option><option value="INCOME">Income</option><option value="EXPENSE">Costs</option><option value="LOSS">Losses</option></select>
          <input type="month" aria-label="Month" value={q.month} onChange={(x) => setQ({ ...q, month: x.target.value })} />
          {q.unitId || q.kind || q.month ? <button className="btn" onClick={() => setQ({ unitId: '', month: '', kind: '' })}>Clear filters</button> : null}
        </div>
        {ent.data && ent.data.length === 0 ? <Empty>No lines yet.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Reference</th><th>Date</th><th>Unit</th><th>Type</th><th>Details</th><th>Amount</th><th /></tr></thead><tbody>
            {pg.slice.map((r) => (
              <tr key={r.id} style={{ opacity: r.reversed || r.isReversal ? 0.55 : 1 }}>
                <td>{r.reference}</td><td>{niceDate(r.entryDate)}</td><td>{r.unit}</td><td>{r.kind} · {r.category}</td>
                <td style={{ maxWidth: 260 }}>{r.description}{r.reason ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>Reason: {r.reason}</div> : null}</td>
                <td><b>{rm(r.amount)}</b></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {r.reversed ? <Pill text="CANCELLED" /> : r.isReversal ? <Pill text="CANCELS ANOTHER" /> : <>
                    <button className="btn" style={{ padding: '4px 10px' }} onClick={async () => { try { const p = await get<{ url: string }>(`/admin/business/entries/${r.id}/proof`); window.open(p.url, '_blank', 'noopener'); } catch (x) { setError(x instanceof Error ? x.message : 'Could not open.'); } }}>Proof</button>{' '}
                    <button className="btn" style={{ padding: '4px 10px' }} onClick={() => { const reason = prompt('Why is this line cancelled? (at least 10 characters)'); if (reason) void run(() => post(`/admin/business/entries/${r.id}/reverse`, { reason }), 'Cancelled. Enter the correct line if needed.'); }}>Cancel line</button></>}
                </td>
              </tr>
            ))}
          </tbody></table></div>
        )}
        <Pager {...pg} />
      </section>
    </DashboardShell>
  );
}
