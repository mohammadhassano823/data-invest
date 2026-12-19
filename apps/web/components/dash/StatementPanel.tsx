'use client';
import { useState } from 'react';
import { download } from '@/lib/api';
import { Err } from './ui';

const pad = (n: number) => String(n).padStart(2, '0');
const local = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Pick any start and end (date and time) or a ready period, then download the PDF. */
export default function StatementPanel({ path }: { path: string }) {
  const now = new Date();
  const [from, setFrom] = useState(local(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [to, setTo] = useState(local(now));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preset = (k: 'hour' | 'day' | 'week' | 'month' | 'last') => {
    const end = new Date();
    const start = new Date(end);
    if (k === 'hour') start.setHours(end.getHours() - 1);
    if (k === 'day') start.setHours(0, 0, 0, 0);
    if (k === 'week') start.setDate(end.getDate() - 7);
    if (k === 'month') { start.setDate(1); start.setHours(0, 0, 0, 0); }
    if (k === 'last') { start.setMonth(end.getMonth() - 1, 1); start.setHours(0, 0, 0, 0); end.setDate(0); end.setHours(23, 59, 59, 0); }
    setFrom(local(start)); setTo(local(end));
  };
  async function go() {
    setBusy(true); setError(null);
    try { await download(`${path}?from=${encodeURIComponent(new Date(from).toISOString())}&to=${encodeURIComponent(new Date(to).toISOString())}`, 'statement.pdf'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not create the statement.'); } finally { setBusy(false); }
  }
  return (
    <section className="panel page-stack">
      <h2>Download a statement (PDF)</h2>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => preset('hour')}>Last hour</button>
        <button className="btn" onClick={() => preset('day')}>Today</button>
        <button className="btn" onClick={() => preset('week')}>Last 7 days</button>
        <button className="btn" onClick={() => preset('month')}>This month</button>
        <button className="btn" onClick={() => preset('last')}>Last month</button>
      </div>
      <div className="dform" style={{ gridTemplateColumns: '1fr 1fr', maxWidth: 640 }}>
        <label>From<input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To<input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <Err>{error}</Err>
      <button className="btn btn-gold" style={{ width: 'fit-content' }} onClick={go} disabled={busy}>{busy ? 'Creating…' : 'Download PDF'}</button>
      <small style={{ color: 'var(--muted)' }}>The statement shows your investments, profit received, any loss, and every wallet movement in the period you choose.</small>
    </section>
  );
}
