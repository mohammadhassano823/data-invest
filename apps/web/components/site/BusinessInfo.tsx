'use client';
import { useSite } from '@/lib/site';

const TYPE: Record<string, string> = { ONLINE: 'Online business', OFFLINE: 'Physical (offline) business', BOTH: 'Online and physical business' };

/** Tells an investor where the money is used and how profit is made, in the company's own words (from Settings). Nothing is invented here. */
export default function BusinessInfo({ title = 'Where your money is used' }: { title?: string }) {
  const site = useSite();
  const b = site?.business;
  if (!site) return null;
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <h2>{title}</h2>
      {!b?.filledIn ? <p style={{ color: 'var(--muted)' }}>The company has not published these details yet. Please ask the company in writing before you invest.</p> : (
        <div className="kv">
          {b.activity ? <div><span>Business</span><b style={{ whiteSpace: 'pre-wrap' }}>{b.activity}</b></div> : null}
          {b.type ? <div><span>Type</span><b>{TYPE[b.type] ?? b.type}</b></div> : null}
          {b.website ? <div><span>Website</span><b>{b.website}</b></div> : null}
          {b.location ? <div><span>Location</span><b style={{ whiteSpace: 'pre-wrap' }}>{b.location}</b></div> : null}
          {b.useOfFunds ? <div><span>How the money is used</span><b style={{ whiteSpace: 'pre-wrap' }}>{b.useOfFunds}</b></div> : null}
          {b.howProfitIsMade ? <div><span>How profit is made</span><b style={{ whiteSpace: 'pre-wrap' }}>{b.howProfitIsMade}</b></div> : null}
          {b.risks ? <div><span>Main risks</span><b style={{ whiteSpace: 'pre-wrap' }}>{b.risks}</b></div> : null}
        </div>
      )}
      <small style={{ color: 'var(--muted)' }}>This is the company&apos;s own statement. Returns are not guaranteed and you can lose money. Monthly profit and loss figures are in Business Reports.</small>
    </section>
  );
}
