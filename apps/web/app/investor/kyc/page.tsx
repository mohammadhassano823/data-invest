'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Err, Note, Pill, Spinner } from '@/components/dash/ui';
import { post, upload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

const empty = { legalName: '', idType: 'NRIC', idNumber: '', dateOfBirth: '', address: '' };

export default function Kyc() {
  const { reload } = useAuth();
  const s = useLoad<{ status: string; note: string | null }>('/investor/kyc');
  const [f, setF] = useState(empty);
  const [files, setFiles] = useState<{ front: File | null; back: File | null; selfie: File | null; address: File | null }>({ front: null, back: null, selfie: null, address: null });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((o) => ({ ...o, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      if (!files.front || !files.selfie) throw new Error('Please add the front of your ID and a selfie.');
      if (f.idType === 'NRIC' && !files.back) throw new Error('Please add the back of your ID card.');
      const docs: { type: string; key: string }[] = [];
      const add = async (type: string, file: File | null) => { if (file) docs.push({ type, key: (await upload<{ key: string }>('/investor/kyc/upload', file)).key }); };
      await add('ID_FRONT', files.front); await add('ID_BACK', files.back); await add('SELFIE', files.selfie); await add('PROOF_OF_ADDRESS', files.address);
      await post('/investor/kyc', { ...f, documents: docs });
      await s.reload(); await reload();
    } catch (x) { setError(x instanceof Error ? x.message : 'Could not send.'); } finally { setBusy(false); }
  }
  const st = s.data?.status ?? 'NOT_SUBMITTED';
  const fileIn = (k: keyof typeof files, label: string, hint?: string) => (
    <label>{label}{hint ? <small style={{ color: 'var(--muted)' }}> {hint}</small> : null}<input type="file" accept="image/*,application/pdf" onChange={(e) => setFiles((o) => ({ ...o, [k]: e.target.files?.[0] ?? null }))} /></label>
  );
  return (
    <DashboardShell title="Identity Check" role="INVESTOR" nav={investorNav}>
      {s.busy && !s.data ? <Spinner /> : null}<Err>{s.error}</Err>
      <section className="panel page-stack">
        <p>Status: <Pill text={st} /></p>
        {st === 'APPROVED' ? <Note>Your identity is verified. You can deposit, invest and withdraw.</Note> : null}
        {st === 'SUBMITTED' || st === 'UNDER_REVIEW' ? <Note>We are checking your documents. You will get a notification when it is done.</Note> : null}
        {s.data?.note ? <Err>{s.data.note}</Err> : null}
        {['NOT_SUBMITTED', 'REJECTED', 'RESUBMISSION_REQUIRED'].includes(st) ? (
          <form className="dform" onSubmit={submit} style={{ maxWidth: 520 }}>
            <p style={{ color: 'var(--muted)', fontSize: 13 }}>We need this once, before you deposit or invest. Your ID number is stored encrypted and only the last 4 digits are shown to staff.</p>
            <label>Full name (as on your ID)<input value={f.legalName} onChange={set('legalName')} required /></label>
            <label>ID type<select value={f.idType} onChange={set('idType')}><option value="NRIC">MyKad (NRIC)</option><option value="PASSPORT">Passport</option><option value="DRIVING_LICENCE">Driving licence</option><option value="OTHER_ID">Other ID</option></select></label>
            <label>ID number<input value={f.idNumber} onChange={set('idNumber')} required /></label>
            <label>Date of birth<input type="date" value={f.dateOfBirth} onChange={set('dateOfBirth')} required /></label>
            <label>Home address<textarea rows={3} value={f.address} onChange={set('address')} required style={{ font: 'inherit', padding: 10, border: '1.5px solid var(--line)', borderRadius: 10 }} /></label>
            {fileIn('front', 'ID – front')}{fileIn('back', 'ID – back', '(for ID cards)')}{fileIn('selfie', 'Selfie holding your ID')}{fileIn('address', 'Proof of address', '(optional: a recent utility bill)')}
            <Err>{error}</Err>
            <button className="btn btn-gold" disabled={busy}>{busy ? 'Sending…' : 'Send for checking'}</button>
          </form>
        ) : null}
      </section>
    </DashboardShell>
  );
}
