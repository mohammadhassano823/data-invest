'use client';
import BusinessInfo from '@/components/site/BusinessInfo';
import BusinessResults from '@/components/site/BusinessResults';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Spinner } from '@/components/dash/ui';
import { niceDate, rm } from '@/lib/api';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type R = { id: string; month: string; title: string; summary: string; publishedAt: string; figures: Record<string, string | number> | null };
const LABEL: Record<string, string> = { deposits: 'Deposits received', withdrawalsPaid: 'Withdrawals paid', realProfitReceived: 'Real profit received', returnsPaidToInvestors: 'Returns paid to investors', lossesRecorded: 'Losses recorded', activeInvestments: 'Running investments', investors: 'Investors' };
const MONEY = new Set(['deposits', 'withdrawalsPaid', 'realProfitReceived', 'returnsPaidToInvestors', 'lossesRecorded']);

export default function Reports() {
  const l = useLoad<R[]>('/reports');
  return (
    <DashboardShell title="Business Reports" role="INVESTOR" nav={investorNav}>
      <BusinessInfo />
      <BusinessResults />
      <Err>{l.error}</Err>{l.busy && !l.data ? <Spinner /> : null}
      {l.data?.length === 0 ? <Empty>No report has been published yet.</Empty> : l.data?.map((r) => (
        <section className="panel" key={r.id} style={{ marginBottom: 16 }}>
          <h2>{r.title} <small style={{ color: 'var(--muted)', fontWeight: 400 }}>· {r.month} · published {niceDate(r.publishedAt)}</small></h2>
          <p style={{ whiteSpace: 'pre-wrap' }}>{r.summary}</p>
          {r.figures ? <div className="kv">{Object.entries(r.figures).map(([k, v]) => <div key={k}><span>{LABEL[k] ?? k}</span><b>{MONEY.has(k) ? rm(String(v)) : String(v)}</b></div>)}</div> : null}
          <small style={{ color: 'var(--muted)' }}>The figures come straight from the company books. Returns are not guaranteed.</small>
        </section>
      ))}
    </DashboardShell>
  );
}
