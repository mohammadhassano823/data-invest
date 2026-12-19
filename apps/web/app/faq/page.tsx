'use client';
import { useEffect, useMemo, useState } from 'react';
import PageHero from '@/components/PageHero';
import SiteFooter from '@/components/SiteFooter';
import { faqs as fallback } from '@/lib/data';

type F = { id: string; category: string; question: string; answer: string };

export default function Faq() {
  const [rows, setRows] = useState<F[] | null>(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  useEffect(() => { fetch('/api/public/faqs').then((r) => (r.ok ? r.json() : [])).then(setRows).catch(() => setRows([])); }, []);
  // Until the admin adds questions, the starter answers are shown.
  const all: F[] = useMemo(() => (rows && rows.length ? rows : fallback.flatMap((g) => g.items.map(([question, answer]) => ({ id: question, category: g.group, question, answer })))), [rows]);
  const cats = [...new Set(all.map((f) => f.category))];
  const shown = all.filter((f) => (!cat || f.category === cat) && (!q || `${f.question} ${f.answer}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <PageHero title="Frequently Asked Questions" subtitle="Quick answers to the things people ask most." crumb="FAQ" />
      <section className="section narrow">
        <div className="toolbar">
          <input placeholder="Search a word" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search questions" />
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
          {q || cat ? <button className="btn" onClick={() => { setQ(''); setCat(''); }}>Clear filters</button> : null}
        </div>
        {rows === null ? <p>Loading…</p> : null}
        {shown.length === 0 && rows !== null ? <p>No question matches. Try another word.</p> : null}
        {cats.filter((c) => shown.some((s) => s.category === c)).map((c) => (
          <div key={c} className="faq-group">
            <h2 className="h3">{c}</h2>
            {shown.filter((s) => s.category === c).map((f) => <details key={f.id} className="faq-item"><summary>{f.question}</summary><p>{f.answer}</p></details>)}
          </div>
        ))}
      </section>
      <SiteFooter />
    </>
  );
}
