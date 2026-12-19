'use client';
import Link from 'next/link';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, KycBanner, Spinner } from '@/components/dash/ui';
import { rm } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Card = { id: string; name: string; description: string | null; minAmount: string; maxAmount: string; durationValue: number; durationUnit: string; exampleProfit: string; exampleTotal: string };

export default function InvestorPlans() {
  const { me } = useAuth();
  const p = useLoad<Card[]>('/plans');
  return (
    <DashboardShell title="Investment Plans" role="INVESTOR" nav={investorNav}>
      <KycBanner status={me?.investor?.kycStatus} />
      <Err>{p.error}</Err>
      {p.busy && !p.data ? <Spinner /> : null}
      {p.data?.length === 0 ? <Empty>No plans are open right now. Please check again soon.</Empty> : null}
      <div className="plan-grid">
        {p.data?.map((x) => (
          <section className="panel" key={x.id}>
            <h2>{x.name}</h2>
            {x.description ? <p style={{ color: 'var(--muted)' }}>{x.description}</p> : null}
            <div className="kv">
              <div><span>Amount</span><b>{rm(x.minAmount)} – {rm(x.maxAmount)}</b></div>
              <div><span>Duration</span><b>{x.durationValue} {x.durationUnit.toLowerCase()}</b></div>
              <div><span>Example profit</span><b>{rm(x.exampleProfit)}</b></div>
              <div className="total"><span>Example total</span><b>{rm(x.exampleTotal)}</b></div>
            </div>
            <Link href={`/investor/plans/${x.id}`} className="btn btn-gold btn-block" style={{ marginTop: 16 }}>View and invest</Link>
          </section>
        ))}
      </div>
    </DashboardShell>
  );
}
