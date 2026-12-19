'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import PageHero from '@/components/PageHero';
import SiteFooter from '@/components/SiteFooter';
import { Icon } from '@/components/Icons';
import { rm } from '@/lib/api';

type Info = { enabled: boolean; terms: string | null; classes: { id: string; name: string; rights: string; pricePerShare: string; availableQuantity: number; minQuantity: number }[] };
const points = [
  ['users', 'Own a part of the business', 'Shareholders hold a share of the company instead of a fixed-date plan.'],
  ['chart', 'Share in the results', 'Dividends are paid only from the company\'s real recorded profit and are not guaranteed.'],
  ['shield', 'Clear paperwork', 'Every purchase has its own saved terms, a share certificate and a record you can view.'],
] as const;

export default function Shareholders() {
  const [info, setInfo] = useState<Info | null>(null);
  useEffect(() => { fetch('/api/public/shares').then((r) => (r.ok ? r.json() : null)).then(setInfo).catch(() => setInfo(null)); }, []);
  return (
    <>
      <PageHero title="Shareholders" subtitle="Become part of the company, not only a plan holder." crumb="Shareholders" />
      <section className="section">
        {info?.enabled ? (
          <>
            <div className="plan-grid">
              {info.classes.map((c) => (
                <article className="plan-card" key={c.id}>
                  <div className="name">{c.name}</div>
                  <div className="amount">{rm(c.pricePerShare)} <small>per share</small></div>
                  <div className="meta">{c.rights}</div>
                  <div className="meta" style={{ marginTop: 6 }}>Available: {c.availableQuantity.toLocaleString('en-MY')} shares · minimum {c.minQuantity}</div>
                  <Link href="/investor/shares" className="btn btn-gold">Request shares</Link>
                </article>
              ))}
            </div>
            {info.terms ? <div className="panel" style={{ marginTop: 24 }}><h2>Share terms</h2><p style={{ whiteSpace: 'pre-line' }}>{info.terms}</p></div> : null}
          </>
        ) : (
          <div className="notice">
            <Icon name="bell" size={22} />
            <div><b>Coming soon.</b> Share ownership will open after our legal paperwork is approved. Send us a message and we will tell you first.</div>
          </div>
        )}
        <div className="card-grid three">
          {points.map(([icon, title, text]) => (
            <div className="info-card" key={title}>
              <span className="ico"><Icon name={icon} size={30} stroke={1.5} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          ))}
        </div>
        <div className="center" style={{ marginTop: 32 }}><Link href="/contact" className="btn btn-gold btn-lg">Contact us</Link></div>
      </section>
      <SiteFooter />
    </>
  );
}
