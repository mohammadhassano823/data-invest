'use client';
import { useEffect, useState } from 'react';
import PageHero from '@/components/PageHero';
import SiteFooter from '@/components/SiteFooter';
import { niceDate } from '@/lib/api';

interface Doc { title: string; version: number; publishedAt: string | null; text: string; draft: boolean }

/** Shows the published text from the admin Legal screen. Until something is published, it says so honestly. */
export default function LegalPage({ title, crumb, type }: { title: string; crumb: string; type: 'terms' | 'privacy' | 'risk-disclosure' }) {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'none'>('loading');
  useEffect(() => { fetch(`/api/public/legal/${type}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => { setDoc(d); setState('ok'); }).catch(() => setState('none')); }, [type]);
  return (
    <>
      <PageHero title={doc?.title ?? title} subtitle="Please read this carefully." crumb={crumb} />
      <section className="section narrow legal">
        {state === 'loading' ? <p>Loading…</p> : null}
        {state === 'none' ? <div className="notice"><b>Not published yet.</b> This document will appear here after it has been approved and published.</div> : null}
        {doc ? (
          <>
            {doc.draft ? <div className="notice"><b>Draft.</b> This text has not been published yet.</div> : null}
            <p style={{ color: 'var(--muted)' }}>Version {doc.version}{doc.publishedAt ? ` · published ${niceDate(doc.publishedAt)}` : ''}</p>
            {doc.text.split(/\n{2,}/).map((p, i) => <p key={i} style={{ whiteSpace: 'pre-line' }}>{p}</p>)}
          </>
        ) : null}
      </section>
      <SiteFooter />
    </>
  );
}
