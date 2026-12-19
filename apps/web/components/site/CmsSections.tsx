'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';

export type Section =
  | { type: 'text'; heading?: string; body?: string }
  | { type: 'list'; heading?: string; items?: string[] }
  | { type: 'cta'; heading?: string; body?: string; buttonLabel?: string; link?: string };

/** Content the admin edits in Website Content. If nothing is published for this page, it shows nothing. */
export default function CmsSections({ slug }: { slug: string }) {
  const [sections, setSections] = useState<Section[]>([]);
  useEffect(() => { fetch(`/api/public/pages/${slug}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && Array.isArray(d.sections)) setSections(d.sections); if (d?.seoTitle) document.title = d.seoTitle; }).catch(() => undefined); }, [slug]);
  if (!sections.length) return null;
  return (
    <section className="section narrow">
      {sections.map((s, i) => (
        <div key={i} style={{ marginBottom: 24 }}>
          {s.heading ? <h2 className="h3">{s.heading}</h2> : null}
          {s.type === 'text' && s.body ? s.body.split(/\n{2,}/).map((p, j) => <p key={j} style={{ whiteSpace: 'pre-line' }}>{p}</p>) : null}
          {s.type === 'list' ? <ul>{(s.items ?? []).map((it, j) => <li key={j}>{it}</li>)}</ul> : null}
          {s.type === 'cta' ? <><p>{s.body}</p>{s.link && s.buttonLabel ? <Link href={s.link} className="btn btn-gold">{s.buttonLabel}</Link> : null}</> : null}
        </div>
      ))}
    </section>
  );
}
