'use client';
import { useEffect } from 'react';
import DashboardShell from '@/components/DashboardShell';
import StatementPanel from '@/components/dash/StatementPanel';
import { Empty, Err, Pill, Spinner } from '@/components/dash/ui';
import { niceDate, rm } from '@/lib/api';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Line = { id: string; reference: string; planName: string; status: string; invested: string; maturityDate: string; profitReceived: string; profitPending: string; loss: string; netResult: string; projectedFinal: string; counted: boolean };
type P = { totals: { invested: string; profitReceived: string; profitPending: string; loss: string; netResult: string; netIsLoss: boolean }; investments: Line[]; wallet: { available: string; reserved: string }; asOf: string };

export default function Portfolio() {
  const p = useLoad<P>('/investor/portfolio');
  useEffect(() => { const t = setInterval(() => { void p.reload(); }, 15_000); return () => clearInterval(t); }, [p]);
  const t = p.data?.totals;
  return (
    <DashboardShell title="Profit & Loss" role="INVESTOR" nav={investorNav}>
      <Err>{p.error}</Err>
      {p.busy && !p.data ? <Spinner /> : null}
      {t ? (
        <>
          <div style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 10 }}><span className="live-dot" />Live. Updated {new Date(p.data!.asOf).toLocaleTimeString()}</div>
          <div className="cards c4">
            <div className="kpi t-blue"><div><b>{rm(t.invested)}</b><span>Invested</span></div></div>
            <div className="kpi t-mint"><div><b className="gain">{rm(t.profitReceived)}</b><span>Profit received</span></div></div>
            <div className="kpi t-sand"><div><b className={Number(t.loss) > 0 ? 'lossc' : ''}>{rm(t.loss)}</b><span>Loss recorded</span></div></div>
            <div className="kpi t-sky"><div><b className={t.netIsLoss ? 'lossc' : 'gain'}>{t.netIsLoss ? '−' : ''}{rm(t.netResult)}</b><span>{t.netIsLoss ? 'Net result (loss)' : 'Net result (profit)'}</span></div></div>
          </div>
          <p style={{ color: 'var(--muted)' }}>Profit still to be paid: <b>{rm(t.profitPending)}</b> · Wallet available: <b>{rm(p.data!.wallet.available)}</b> · On hold: <b>{rm(p.data!.wallet.reserved)}</b></p>
          {t.netIsLoss ? <div className="form-error">Your investments are currently showing a loss of {rm(t.netResult)}. See the details below. Each loss is recorded by the company with a reason and proof.</div> : null}
        </>
      ) : null}
      <section className="panel" style={{ margin: '18px 0' }}>
        <h2>Each investment</h2>
        {p.data?.investments.length === 0 ? <Empty>No investments yet.</Empty> : (
          <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Plan</th><th>Status</th><th>Invested</th><th>Profit received</th><th>Profit pending</th><th>Loss</th><th>Net</th><th>Expected final</th><th>Paid on</th></tr></thead><tbody>
            {p.data?.investments.map((i) => {
              const net = Number(i.netResult);
              return (
                <tr key={i.id}><td>{i.planName}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{i.reference}</div></td><td><Pill text={i.status} /></td><td>{rm(i.invested)}</td>
                  <td className="gain">{rm(i.profitReceived)}</td><td>{rm(i.profitPending)}</td><td className={Number(i.loss) > 0 ? 'lossc' : ''}>{rm(i.loss)}</td>
                  <td className={net < 0 ? 'lossc' : 'gain'}>{net < 0 ? '−' : ''}{rm(Math.abs(net))}</td><td><b>{rm(i.projectedFinal)}</b></td><td>{niceDate(i.maturityDate)}</td></tr>
              );
            })}
          </tbody></table></div>
        )}
      </section>
      <StatementPanel path="/investor/statement" />
    </DashboardShell>
  );
}
