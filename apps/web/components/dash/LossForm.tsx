'use client';
import { useState } from 'react';
import { post, upload } from '@/lib/api';
import { Err, Note } from './ui';

/** Record a loss with a reason and proof. For one investment (amount) or a whole plan (percent). */
export default function LossForm({ target, onDone }: { target: { kind: 'investment' | 'plan'; id: string }; onDone: () => void }) {
  const plan = target.kind === 'plan';
  const [value, setValue] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(null); setOk(null);
    if (!file) { setError('Please attach the proof of the loss.'); return; }
    if (!confirm(plan ? `Record a loss of ${value}% on every running investment in this plan? The investors will be told.` : `Record a loss of RM ${value}? The investor will be told. This cannot be edited later.`)) return;
    setBusy(true);
    try {
      const up = await upload<{ key: string }>('/admin/proofs', file);
      const r = await post(plan ? `/admin/plans/${target.id}/loss` : `/admin/investments/${target.id}/loss`, plan ? { percent: value, lossDate: date, reason, proofKey: up.key } : { amount: value, lossDate: date, reason, proofKey: up.key });
      setOk(plan ? `Recorded on ${r.investments} investments, RM ${r.total} in total.` : 'Loss recorded.');
      setValue(''); setReason(''); setFile(null); onDone();
    } catch (x) { setError(x instanceof Error ? x.message : 'Could not save.'); } finally { setBusy(false); }
  }
  return (
    <form className="dform" onSubmit={submit} style={{ maxWidth: 'none', background: '#fff7f6', border: '1px solid #fecdca', padding: 14, borderRadius: 12 }}>
      <b style={{ color: '#b42318' }}>{plan ? 'Record a loss for the whole plan' : 'Record a loss'}</b>
      <label>{plan ? 'Loss as a percent of the money invested (for example 5)' : 'Amount lost (RM)'}<input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value.replace(/[^0-9.]/g, ''))} required /></label>
      <label>Date of the loss<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
      <label>What happened (the investor will read this)<input value={reason} onChange={(e) => setReason(e.target.value)} minLength={10} required /></label>
      <label>Proof (photo or PDF)<input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required /></label>
      <Err>{error}</Err><Note>{ok}</Note>
      <button className="btn" disabled={busy} style={{ background: '#b42318', color: '#fff' }}>{busy ? 'Please wait…' : 'Record loss'}</button>
    </form>
  );
}
