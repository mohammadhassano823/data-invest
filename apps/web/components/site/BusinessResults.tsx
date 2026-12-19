'use client';
import { rm } from '@/lib/api';
import { useLoad } from '@/lib/useLoad';

type Tot = { income: string; expenses: string; losses: string; net: string; netIsLoss: boolean };
type Unit = { id: string; name: string; mode: string; description: string; location: string; total: Tot; months: ({ month: string } & Tot)[] };
type Sum = { units: Unit[]; total: Tot };

/** Monthly income, costs, losses and net per business unit, straight from the company books. */
export default function BusinessResults() {
  const l = useLoad<Sum>('/business/overview');
  if (!l.data || l.data.units.length === 0) return null;
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <h2>How the business is doing</h2>
      {l.data.units.map((u) => (
        <div key={u.id} style={{ marginBottom: 14 }}>
          <b>{u.name}</b> <small style={{ color: 'var(--muted)' }}>{u.mode === 'ONLINE' ? 'Online' : 'Physical'}{u.location ? ` · ${u.location}` : ''}</small>
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Month</th><th>Income</th><th>Costs</th><th>Losses</th><th>Net</th></tr></thead><tbody>
            {u.months.map((m) => <tr key={m.month}><td>{m.month}</td><td>{rm(m.income)}</td><td>{rm(m.expenses)}</td><td>{rm(m.losses)}</td><td className={m.netIsLoss ? 'lossc' : 'gain'}>{m.netIsLoss ? '−' : ''}{rm(m.net.replace('-', ''))}</td></tr>)}
          </tbody></table></div>
        </div>
      ))}
      <small style={{ color: 'var(--muted)' }}>Every line is backed by a proof file kept by the company. A loss here can reduce what investors receive. Returns are not guaranteed.</small>
    </section>
  );
}
