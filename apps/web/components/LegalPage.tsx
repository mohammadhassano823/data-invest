'use client';
import { useEffect, useState } from 'react';
import PageHero from '@/components/PageHero';
import SiteFooter from '@/components/SiteFooter';
import { niceDate } from '@/lib/api';
import { COMPANY_EMAIL, LEGAL, type LegalSlug } from '@/lib/legal-content';
import { useSite } from '@/lib/site';

interface Doc { title: string; version: number; publishedAt: string | null; text: string; draft: boolean }
const slugId = (h: string, i: number) => `s${i + 1}-${h.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;

/** Shows the text published on the admin Legal screen. Until something is published there, it shows the built-in draft for legal review. */
export default function LegalPage({ crumb, type }: { crumb: string; type: LegalSlug }) {
  const draft = LEGAL[type];
  const email = useSite()?.company?.email || COMPANY_EMAIL;
  const [doc, setDoc] = useState<Doc | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'none'>(type === 'kyc-aml' ? 'none' : 'loading');
  useEffect(() => {
    if (type === 'kyc-aml') return;
    fetch(`/api/public/legal/${type}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => { setDoc(d); setState('ok'); }).catch(() => setState('none'));
  }, [type]);
  return (
    <>
      <PageHero title={doc?.title ?? draft.title} subtitle="Please read this carefully." crumb={crumb} />
      <section className="section legal-wrap">
        {state === 'loading' ? <p>Loading…</p> : null}
        {state === 'ok' && doc ? (
          <article className="legal-doc narrow-doc">
            {doc.draft ? <div className="notice"><b>Draft.</b> This text has not been published yet.</div> : null}
            <p className="legal-meta">Version {doc.version}{doc.publishedAt ? ` · published ${niceDate(doc.publishedAt)}` : ''}</p>
            {doc.text.split(/\n{2,}/).map((p, i) => {
              const h = /^(\d+)\. ([^\n]{2,70})$/.exec(p);
              if (h) return <h2 key={i}><span>{h[1]}</span>{h[2]}</h2>;
              if (i === 0 && /^[^\n]{2,40}$/.test(p) && !/[.:]$/.test(p)) return <h2 key={i}>{p}</h2>;
              if (p.startsWith('\u2022 ')) return <ul key={i}>{p.split('\n').map((l) => <li key={l}>{l.replace(/^\u2022 /, '')}</li>)}</ul>;
              return <p key={i} style={{ whiteSpace: 'pre-line' }}>{p}</p>;
            })}
          </article>
        ) : null}
        {state === 'none' ? (
          <div className="legal-layout">
            <nav className="legal-toc" aria-label="On this page">
              <b>On this page</b>
              <a href="#intro">{draft.introHeading}</a>
              {draft.sections.map((s, i) => <a key={s.h} href={`#${slugId(s.h, i)}`}>{i + 1}. {s.h}</a>)}
              <a href="#contact">{draft.sections.length + 1}. Contact</a>
            </nav>
            <article className="legal-doc">
              <h2 id="intro">{draft.introHeading}</h2>
              {draft.intro.map((p) => <p key={p}>{p}</p>)}
              {draft.sections.map((s, i) => (
                <section key={s.h} id={slugId(s.h, i)}>
                  <h2><span>{i + 1}</span>{s.h}</h2>
                  {s.p?.map((p) => <p key={p}>{p}</p>)}
                  {s.list ? <ul>{s.list.map((l) => <li key={l}>{l}</li>)}</ul> : null}
                  {s.after?.map((p) => <p key={p}>{p}</p>)}
                </section>
              ))}
              <section id="contact">
                <h2><span>{draft.sections.length + 1}</span>Contact</h2>
                {draft.contactLine ? <p>{draft.contactLine}</p> : <p>For questions about this page:</p>}
                <p>Email: <a href={`mailto:${email}`}>{email}</a></p>
              </section>
            </article>
          </div>
        ) : null}
      </section>
      <SiteFooter />
    </>
  );
}
