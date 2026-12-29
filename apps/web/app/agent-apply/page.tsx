'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Err, Note } from '@/components/dash/ui';
import { post } from '@/lib/api';

export default function AgentApply() {
  const [f, setF] = useState({ fullName: '', email: '', phone: '+60', country: 'MY', password: '', confirmPassword: '', businessName: '', ssmNumber: '', businessAddress: '', experienceNote: '', recruiterCode: '', acceptTerms: false });
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'form' | 'code' | 'done'>('form');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const r = new URLSearchParams(window.location.search).get('ref'); if (r) setF((o) => ({ ...o, recruiterCode: r.toUpperCase().slice(0, 20) })); }, []);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((o) => ({ ...o, [k]: e.target.value }));
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(null); try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(false); } };
  return (
    <main style={{ maxWidth: 560, margin: '40px auto', padding: 20 }}>
      <h1>Apply to become an agent</h1>
      <p style={{ color: 'var(--muted)' }}>An admin reviews every application. Agents only introduce investors. They never hold or handle investor money.</p>
      <Err>{error}</Err>
      {step === 'form' ? (
        <form className="dform" style={{ maxWidth: 'none' }} onSubmit={(e) => { e.preventDefault(); void run(async () => { const { acceptTerms, ...rest } = f; await post('/auth/agent/apply', { ...rest, acceptTerms, businessName: f.businessName || undefined, ssmNumber: f.ssmNumber || undefined, businessAddress: f.businessAddress || undefined, experienceNote: f.experienceNote || undefined, recruiterCode: f.recruiterCode.trim() || undefined }); setStep('code'); }); }}>
          <label>Full name<input value={f.fullName} onChange={set('fullName')} required /></label>
          <label>Email<input type="email" value={f.email} onChange={set('email')} required /></label>
          <label>Phone<input value={f.phone} onChange={set('phone')} required /></label>
          <label>Country (2 letters)<input maxLength={2} value={f.country} onChange={set('country')} required /></label>
          <label>Business name (if any)<input value={f.businessName} onChange={set('businessName')} /></label>
          <label>SSM registration number (if any)<input value={f.ssmNumber} onChange={set('ssmNumber')} /></label>
          <label>Business address<input value={f.businessAddress} onChange={set('businessAddress')} /></label>
          <label>Recruiter code (only if another agent invited you)<input value={f.recruiterCode} onChange={set('recruiterCode')} maxLength={20} /></label>
          <label>Your experience<textarea rows={3} value={f.experienceNote} onChange={set('experienceNote')} style={{ font: 'inherit', padding: 10, border: '1.5px solid var(--line)', borderRadius: 10 }} /></label>
          <label>Password<input type="password" value={f.password} onChange={set('password')} required /></label>
          <label>Confirm password<input type="password" value={f.confirmPassword} onChange={set('confirmPassword')} required /></label>
          <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={f.acceptTerms} onChange={(e) => setF({ ...f, acceptTerms: e.target.checked })} /> I accept the agent terms</label>
          <button className="btn btn-gold" disabled={busy}>{busy ? 'Please wait…' : 'Apply'}</button>
        </form>
      ) : null}
      {step === 'code' ? (
        <form className="dform" onSubmit={(e) => { e.preventDefault(); void run(async () => { await post('/auth/verify-email', { email: f.email, code }); setStep('done'); }); }}>
          <Note>We emailed a 6-digit code to {f.email}.</Note>
          <label>Code<input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required /></label>
          <button className="btn btn-gold" disabled={busy}>Confirm</button>
        </form>
      ) : null}
      {step === 'done' ? <><Note>Email confirmed. You can log in now. An admin will review your application and you will get a notification.</Note><Link className="btn btn-gold" href="/login">Go to login</Link></> : null}
    </main>
  );
}
