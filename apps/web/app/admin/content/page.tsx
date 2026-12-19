'use client';
import { useEffect, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Field, Note, Pill, Spinner } from '@/components/dash/ui';
import { ApiError, api, get, post, upload } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Section = { type: 'text' | 'list' | 'cta'; heading?: string; body?: string; items?: string[]; buttonLabel?: string; link?: string };
type Page = { slug: string; title: string; status: string; published: Section[]; draft: Section[] | null; seoTitle: string | null; seoDescription: string | null };
type Faq = { id: string; category: string; question: string; answer: string; position: number; status: string };
type Banner = { id: string; title: string; link: string | null; imageKey: string | null; position: number; status: string };
const SLUGS = ['home', 'about', 'how-it-works'];

function PageEditor() {
  const list = useLoad<{ slug: string; title: string; status: string; hasDraft: boolean }[]>('/admin/content/pages');
  const [slug, setSlug] = useState('home');
  const [title, setTitle] = useState(''); const [seoTitle, setSeoTitle] = useState(''); const [seoDesc, setSeoDesc] = useState('');
  const [sections, setSections] = useState<Section[]>([]); const [status, setStatus] = useState('NEW');
  const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null); const [prev, setPrev] = useState(false);
  useEffect(() => {
    setMsg(null); setErr(null); setPrev(false);
    get<Page>(`/admin/content/pages/${slug}`).then((p) => { setTitle(p.title); setSeoTitle(p.seoTitle ?? ''); setSeoDesc(p.seoDescription ?? ''); setSections((p.draft ?? p.published ?? []) as Section[]); setStatus(p.status); })
      .catch(() => { setTitle(slug.replace(/-/g, ' ')); setSeoTitle(''); setSeoDesc(''); setSections([]); setStatus('NEW'); });
  }, [slug]);
  const upd = (i: number, patch: Partial<Section>) => setSections((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const run = async (fn: () => Promise<unknown>, ok: string) => { setErr(null); setMsg(null); try { await fn(); setMsg(ok); await list.reload(); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save.'); } };
  const save = () => run(() => api('PUT', `/admin/content/pages/${slug}`, { title, sections, seoTitle: seoTitle || undefined, seoDescription: seoDesc || undefined }), 'Draft saved.');
  return (
    <div className="page-stack">
      <div className="toolbar"><select value={slug} onChange={(e) => setSlug(e.target.value)}>{SLUGS.map((s) => <option key={s} value={s}>{s}</option>)}</select><Pill text={status} /></div>
      <Err>{err}</Err><Note>{msg}</Note>
      <section className="panel" style={{ maxWidth: 760 }}>
        <Field label="Page title" required><input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Search title (up to 70 characters)"><input maxLength={70} value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} /></Field>
        <Field label="Search description (up to 170 characters)"><textarea maxLength={170} rows={2} value={seoDesc} onChange={(e) => setSeoDesc(e.target.value)} /></Field>
        <h2>Text sections</h2>
        {sections.length === 0 ? <Empty>No sections yet.</Empty> : null}
        {sections.map((s, i) => (
          <div key={i} className="panel" style={{ marginBottom: 10 }}>
            <div className="toolbar"><select value={s.type} onChange={(e) => upd(i, { type: e.target.value as Section['type'] })}><option value="text">Text</option><option value="list">List</option><option value="cta">Button</option></select>
              <button className="btn" disabled={i === 0} onClick={() => setSections((a) => { const b = [...a]; [b[i - 1], b[i]] = [b[i], b[i - 1]]; return b; })}>Up</button>
              <button className="btn" disabled={i === sections.length - 1} onClick={() => setSections((a) => { const b = [...a]; [b[i + 1], b[i]] = [b[i], b[i + 1]]; return b; })}>Down</button>
              <button className="btn" onClick={() => setSections((a) => a.filter((_, j) => j !== i))}>Remove</button></div>
            <Field label="Heading"><input value={s.heading ?? ''} onChange={(e) => upd(i, { heading: e.target.value })} /></Field>
            {s.type !== 'list' ? <Field label="Text"><textarea rows={4} value={s.body ?? ''} onChange={(e) => upd(i, { body: e.target.value })} /></Field> : <Field label="Items (one per line)"><textarea rows={4} value={(s.items ?? []).join('\n')} onChange={(e) => upd(i, { items: e.target.value.split('\n') })} /></Field>}
            {s.type === 'cta' ? <><Field label="Button label"><input value={s.buttonLabel ?? ''} onChange={(e) => upd(i, { buttonLabel: e.target.value })} /></Field><Field label="Button link (for example /plans)"><input value={s.link ?? ''} onChange={(e) => upd(i, { link: e.target.value })} /></Field></> : null}
          </div>
        ))}
        <div className="toolbar">
          <button className="btn" onClick={() => setSections((s) => [...s, { type: 'text', heading: '', body: '' }])}>Add section</button>
          <button className="btn" onClick={save} disabled={!title}>Save draft</button>
          <button className="btn" onClick={() => setPrev((p) => !p)}>Preview</button>
          <button className="btn btn-gold" onClick={() => { if (confirm('Publish this page to the public website?')) void run(async () => { await save(); await post(`/admin/content/pages/${slug}/publish`); setStatus('PUBLISHED'); }, 'Published.'); }}>Publish</button>
          <button className="btn" onClick={() => { if (confirm('Hide this page from the public website?')) void run(() => post(`/admin/content/pages/${slug}/hide`), 'Hidden.'); }}>Hide</button>
        </div>
      </section>
      {prev ? <section className="panel"><h2>Preview (not public until you publish)</h2><h3>{title}</h3>{sections.map((s, i) => <div key={i}>{s.heading ? <h4>{s.heading}</h4> : null}{s.type === 'list' ? <ul>{(s.items ?? []).map((x, j) => <li key={j}>{x}</li>)}</ul> : <p style={{ whiteSpace: 'pre-wrap' }}>{s.body}</p>}{s.type === 'cta' && s.buttonLabel ? <span className="btn btn-gold">{s.buttonLabel}</span> : null}</div>)}</section> : null}
    </div>
  );
}

function Faqs() {
  const l = useLoad<Faq[]>('/admin/content/faqs');
  const blank = { id: '', category: 'General', question: '', answer: '', position: 0, visible: true };
  const [f, setF] = useState(blank); const [err, setErr] = useState<string | null>(null);
  async function save() { setErr(null); try { await api(f.id ? 'PUT' : 'POST', f.id ? `/admin/content/faqs/${f.id}` : '/admin/content/faqs', { category: f.category, question: f.question, answer: f.answer, position: Number(f.position), visible: f.visible }); setF(blank); await l.reload(); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save.'); } }
  return (
    <div className="grid-2">
      <section className="panel"><h2>{f.id ? 'Edit question' : 'New question'}</h2><Err>{err}</Err>
        <Field label="Category" required><input value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} /></Field>
        <Field label="Question" required><input value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} /></Field>
        <Field label="Answer" required><textarea rows={4} value={f.answer} onChange={(e) => setF({ ...f, answer: e.target.value })} /></Field>
        <Field label="Order"><input type="number" value={f.position} onChange={(e) => setF({ ...f, position: Number(e.target.value) })} /></Field>
        <label><input type="checkbox" checked={f.visible} onChange={(e) => setF({ ...f, visible: e.target.checked })} /> Visible on the website</label>
        <div className="toolbar" style={{ marginTop: 10 }}><button className="btn btn-gold" onClick={save} disabled={!f.question || !f.answer}>Save</button>{f.id ? <button className="btn" onClick={() => setF(blank)}>Cancel</button> : null}</div>
      </section>
      <section className="panel"><h2>Questions</h2>{l.busy && !l.data ? <Spinner /> : null}{l.data?.length === 0 ? <Empty>No questions yet. The website shows starter answers until you add some.</Empty> : null}
        {l.data?.map((q) => <div key={q.id} style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}><b>{q.question}</b> <Pill text={q.status} /><div style={{ fontSize: 13, color: 'var(--muted)' }}>{q.category} · order {q.position}</div><button className="btn" onClick={() => setF({ id: q.id, category: q.category, question: q.question, answer: q.answer, position: q.position, visible: q.status === 'PUBLISHED' })}>Edit</button></div>)}
      </section>
    </div>
  );
}

function Banners() {
  const l = useLoad<Banner[]>('/admin/content/banners');
  const blank = { id: '', title: '', link: '', imageKey: '', position: 0, visible: true };
  const [f, setF] = useState(blank); const [err, setErr] = useState<string | null>(null);
  async function save() { setErr(null); try { await api(f.id ? 'PUT' : 'POST', f.id ? `/admin/content/banners/${f.id}` : '/admin/content/banners', { title: f.title, link: f.link || undefined, imageKey: f.imageKey || undefined, position: Number(f.position), visible: f.visible }); setF(blank); await l.reload(); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save.'); } }
  return (
    <div className="grid-2">
      <section className="panel"><h2>{f.id ? 'Edit banner' : 'New banner'}</h2><Err>{err}</Err>
        <Field label="Title" required><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Link"><input value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="/plans" /></Field>
        <Field label="Image (JPG or PNG)"><input type="file" accept="image/png,image/jpeg" onChange={async (e) => { const file = e.target.files?.[0]; if (file) try { setF({ ...f, imageKey: (await upload<{ key: string }>('/admin/content/image', file)).key }); } catch (x) { setErr(x instanceof Error ? x.message : 'Upload failed.'); } }} /></Field>
        {f.imageKey ? <small>Image attached.</small> : null}
        <Field label="Order"><input type="number" value={f.position} onChange={(e) => setF({ ...f, position: Number(e.target.value) })} /></Field>
        <label><input type="checkbox" checked={f.visible} onChange={(e) => setF({ ...f, visible: e.target.checked })} /> Visible</label>
        <div className="toolbar" style={{ marginTop: 10 }}><button className="btn btn-gold" onClick={save} disabled={!f.title}>Save</button>{f.id ? <button className="btn" onClick={() => setF(blank)}>Cancel</button> : null}</div>
      </section>
      <section className="panel"><h2>Banners</h2>{l.data?.length === 0 ? <Empty>No banners.</Empty> : null}
        {l.data?.map((b) => <div key={b.id} style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}><b>{b.title}</b> <Pill text={b.status} /><div><button className="btn" onClick={() => setF({ id: b.id, title: b.title, link: b.link ?? '', imageKey: b.imageKey ?? '', position: b.position, visible: b.status === 'PUBLISHED' })}>Edit</button></div></div>)}
      </section>
    </div>
  );
}

export default function Content() {
  const [tab, setTab] = useState<'pages' | 'faqs' | 'banners'>('pages');
  return (
    <DashboardShell title="Website Content" role="SUPER_ADMIN" nav={adminNav}>
      <div className="tabs">{(['pages', 'faqs', 'banners'] as const).map((t) => <button key={t} className={`btn ${t === tab ? 'btn-gold' : ''}`} onClick={() => setTab(t)}>{t === 'pages' ? 'Pages' : t === 'faqs' ? 'FAQs' : 'Banners'}</button>)}</div>
      <p style={{ color: 'var(--muted)' }}>Contact details, company registration number and licence details are edited in Settings. Plans shown on the Home page are picked automatically from your published plans. Legal documents have their own screen.</p>
      {tab === 'pages' ? <PageEditor /> : tab === 'faqs' ? <Faqs /> : <Banners />}
    </DashboardShell>
  );
}
