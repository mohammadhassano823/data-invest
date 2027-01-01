import Link from 'next/link';

const EXAMPLES = [
  { name: 'Example Plan A', amount: 'RM 1,000', duration: '30 days', payout: 'Paid at maturity' },
  { name: 'Example Plan B', amount: 'RM 5,000', duration: '60 days', payout: 'Paid at maturity' },
  { name: 'Example Plan C', amount: 'RM 10,000', duration: '90 days', payout: 'Paid monthly' },
];

/** The public website shows example plans only. The real plans change every day and are shown inside the investor's own dashboard. */
export function SeeRealPlans({ compact = false }: { compact?: boolean }) {
  return (
    <div className="note center" style={{ maxWidth: 760, margin: compact ? '18px auto 0' : '0 auto 22px', background: '#FFF8E6', border: '1px solid #FFC34D', borderRadius: 12, padding: '14px 18px', color: '#071B3D' }}>
      <b>To see the original plans properly you have to create your account.</b> If you already have an account, just log in to see the original plans.
      <div style={{ marginTop: 12, display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
        <Link href="/register" className="btn btn-gold">Create account</Link>
        <Link href="/login" className="btn btn-ghost" style={{ borderColor: '#071B3D', color: '#071B3D' }}>Log in</Link>
      </div>
    </div>
  );
}

export default function ExamplePlans({ limit }: { limit?: number }) {
  return (
    <>
      <div className="plan-grid">
        {EXAMPLES.slice(0, limit ?? EXAMPLES.length).map((p) => (
          <article className="plan-card" key={p.name} aria-label={`${p.name} (example only)`}>
            <div className="name">{p.name}</div>
            <div className="amount">{p.amount}</div>
            <div className="meta">Duration: {p.duration} &nbsp;|&nbsp; {p.payout}</div>
            <div className="meta" style={{ marginTop: 6 }}>The projected profit is shown with every real plan.</div>
            <div className="meta" style={{ marginTop: 10, fontWeight: 700, color: '#8A6A00' }}>EXAMPLE ONLY. Not an offer.</div>
          </article>
        ))}
      </div>
      <SeeRealPlans compact />
    </>
  );
}
