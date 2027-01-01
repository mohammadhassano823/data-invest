'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { post } from '@/lib/api';
import { homeFor, useAuth } from '@/lib/auth';
import { Icon } from './Icons';
import { LogoMark } from './Logo';
import BackButton from './BackButton';

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

function Card({ title, sub, children, size = 56 }: { title: string; sub: string; children: ReactNode; size?: number }) {
  return (
    <main className="login-wrap">
      <div className="login-card">
        <div style={{ textAlign: 'left' }}><BackButton className="back-btn dark" /></div>
        <Link href="/" aria-label="Go to the home page" style={{ display: 'grid', placeItems: 'center' }}><LogoMark size={size} onLight /></Link>
        <div style={{ fontSize: 28, fontWeight: 800, marginTop: 6, letterSpacing: -0.5 }}>DataNexaPro</div>
        <h1>{title}</h1>
        <div className="sub">{sub}</div>
        {children}
      </div>
    </main>
  );
}
const Err = ({ children }: { children?: string | null }) => (children ? <div className="form-error" role="alert">{children}</div> : null);

export function LoginForm() {
  const { login, finishLogin } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [otp, setOtp] = useState(false);
  const [totp, setTotp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [justReset, setJustReset] = useState(false);
  useEffect(() => { if (new URLSearchParams(window.location.search).get('reset') === '1') setJustReset(true); }, []);

  async function go(t: Parameters<typeof finishLogin>[0] | null) {
    const m = t ? await finishLogin(t) : null;
    if (m) router.replace(m.mustChangePassword ? '/change-password' : homeFor(m.role));
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      if (totp) {
        const r = await login(email.trim().toLowerCase(), password, code);
        if (typeof r === 'object') router.replace(r.mustChangePassword ? '/change-password' : homeFor(r.role));
      } else if (otp) {
        const t = await post('/auth/login/verify-otp', { email: email.trim().toLowerCase(), code });
        await go(t);
      } else {
        const r = await login(email.trim().toLowerCase(), password);
        if (r === 'OTP') setOtp(true);
        else if (r === 'TOTP') { setTotp(true); setCode(''); }
        else router.replace(r.mustChangePassword ? '/change-password' : homeFor(r.role));
      }
    } catch (err) { setError(msg(err)); } finally { setBusy(false); }
  }

  return (
    <Card title="Welcome Back!" sub={totp ? 'Enter the 6-digit code from your authenticator app' : otp ? 'Enter the 6-digit code we emailed you' : 'Sign in to your account'}>
      <form onSubmit={submit} style={{ display: 'contents' }}>
        {!otp && !totp ? (
          <>
            <label className="field"><Icon name="mail" size={18} /><input type="email" placeholder="Email Address" aria-label="Email address" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></label>
            <label className="field"><Icon name="lock" size={18} /><input type="password" placeholder="Password" aria-label="Password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label>
            {justReset ? <div className="form-note" role="status">Your password was changed. Please log in with the new password.</div> : null}
        <div className="row-between"><span /><Link href="/forgot-password">Forgot Password?</Link></div>
          </>
        ) : (
          <label className="field"><Icon name="lock" size={18} /><input inputMode="numeric" maxLength={6} placeholder="6-digit code" aria-label="Code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required /></label>
        )}
        <Err>{error}</Err>
        <button className="btn btn-gold btn-block" disabled={busy} type="submit">{busy ? 'Please wait…' : otp || totp ? 'Confirm code' : 'Login'}</button>
      </form>
      <div className="foot">Don&apos;t have an account? <Link href="/register">Sign Up</Link></div>
    </Card>
  );
}

export function RegisterForm() {
  const { login } = useAuth();
  const router = useRouter();
  const [f, setF] = useState({ fullName: '', email: '', phone: '+60', password: '', confirmPassword: '', referralCode: '' });
  const [viaAgent, setViaAgent] = useState<'' | 'yes' | 'no'>('');
  const [agree, setAgree] = useState(false);
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'form' | 'code'>('form');
  useEffect(() => { const r = new URLSearchParams(window.location.search).get('ref'); if (r) { setViaAgent('yes'); setF((o) => ({ ...o, referralCode: r.toUpperCase().slice(0, 20) })); } }, []);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((o) => ({ ...o, [k]: e.target.value }));
  const email = f.email.trim().toLowerCase();

  async function create(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await post('/auth/register', { ...f, email, referralCode: viaAgent === 'yes' ? (f.referralCode.trim().toUpperCase() || undefined) : undefined, noAgent: viaAgent === 'no' ? true : undefined, country: 'MY', acceptTerms: agree, acceptPrivacy: agree, acceptRisk: agree });
      setStep('code');
    } catch (err) { setError(msg(err)); } finally { setBusy(false); }
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await post('/auth/verify-email', { email, code });
      const m = await login(email, f.password);
      if (typeof m === 'object') router.replace(homeFor(m.role)); else router.replace('/login');
    } catch (err) { setError(msg(err)); } finally { setBusy(false); }
  }
  async function resend() {
    setError(null); setNote(null);
    try { await post('/auth/resend-otp', { email, purpose: 'EMAIL_VERIFY' }); setNote('A new code is on its way.'); } catch (err) { setError(msg(err)); }
  }

  if (step === 'code') {
    return (
      <Card title="Check your email" sub={`We sent a 6-digit code to ${email}`} size={52}>
        <form onSubmit={verify} style={{ display: 'contents' }}>
          <label className="field"><Icon name="lock" size={18} /><input inputMode="numeric" maxLength={6} placeholder="6-digit code" aria-label="Code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required /></label>
          <Err>{error}</Err>{note ? <div className="form-note">{note}</div> : null}
          <button className="btn btn-gold btn-block" disabled={busy || code.length !== 6} type="submit">{busy ? 'Please wait…' : 'Confirm and continue'}</button>
        </form>
        <div className="foot"><a href="#" onClick={(e) => { e.preventDefault(); void resend(); }}>Send a new code</a></div>
      </Card>
    );
  }
  return (
    <Card title="Create your account" sub="It takes less than two minutes" size={52}>
      <form onSubmit={create} style={{ display: 'contents' }}>
        <label className="field"><Icon name="user" size={18} /><input placeholder="Full name (as on your ID)" aria-label="Full name" value={f.fullName} onChange={set('fullName')} autoComplete="name" required /></label>
        <label className="field"><Icon name="mail" size={18} /><input type="email" placeholder="Email Address" aria-label="Email address" value={f.email} onChange={set('email')} autoComplete="email" required /></label>
        <label className="field"><Icon name="phone" size={18} /><input type="tel" placeholder="Phone, e.g. +60123456789" aria-label="Phone number" value={f.phone} onChange={set('phone')} autoComplete="tel" required /></label>
        <label className="field"><Icon name="lock" size={18} /><input type="password" placeholder="Password" aria-label="Password" value={f.password} onChange={set('password')} autoComplete="new-password" required /></label>
        <label className="field"><Icon name="lock" size={18} /><input type="password" placeholder="Confirm password" aria-label="Confirm password" value={f.confirmPassword} onChange={set('confirmPassword')} autoComplete="new-password" required /></label>
        <fieldset className="agent-choice" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ fontWeight: 600, marginBottom: 6 }}>Did an agent refer you?</legend>
          <label className="agree" style={{ marginRight: 18 }}><input type="radio" name="viaAgent" checked={viaAgent === 'yes'} onChange={() => setViaAgent('yes')} /><span>Yes, I have an agent code</span></label>
          <label className="agree"><input type="radio" name="viaAgent" checked={viaAgent === 'no'} onChange={() => setViaAgent('no')} /><span>No agent</span></label>
        </fieldset>
        {viaAgent === 'yes' ? <label className="field"><Icon name="share" size={18} /><input placeholder="Registration code from your agent" aria-label="Registration code from your agent" required value={f.referralCode} onChange={set('referralCode')} /></label> : null}
        <div className="row-between" style={{ justifyContent: 'flex-start' }}>
          <label className="agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>I accept the <Link href="/terms">Terms</Link>, the <Link href="/privacy">Privacy Policy</Link> and the <Link href="/risk-disclosure">Risk Disclosure</Link>. I understand returns are not guaranteed.</span></label>
        </div>
        <Err>{error}</Err>
        <button className="btn btn-gold btn-block" disabled={busy || !agree || !viaAgent || (viaAgent === 'yes' && !f.referralCode.trim())} type="submit">{busy ? 'Please wait…' : 'Create Account'}</button>
      </form>
      <div className="foot">Already have an account? <Link href="/login">Login</Link></div>
    </Card>
  );
}

export function ForgotForm() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [step, setStep] = useState<'email' | 'reset'>('email');
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [totp, setTotp] = useState('');
  const [needTotp, setNeedTotp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const e = email.trim().toLowerCase();

  async function send(ev: React.FormEvent) {
    ev.preventDefault(); setBusy(true); setError(null);
    try { await post('/auth/forgot-password', { email: e }); setStep('reset'); } catch (x) { setError(msg(x)); } finally { setBusy(false); }
  }
  async function reset(ev: React.FormEvent) {
    ev.preventDefault(); setBusy(true); setError(null);
    try { const r = await post<{ totpRequired?: boolean }>('/auth/reset-password', { email: e, code, newPassword: pw, confirmPassword: pw2, ...(totp ? { totp } : {}) }); if (r?.totpRequired) { setNeedTotp(true); setError('Enter the code from your authenticator app as well.'); } else router.replace('/login?reset=1'); } catch (x) { setError(msg(x)); } finally { setBusy(false); }
  }

  return step === 'email' ? (
    <Card title="Forgot your password?" sub="Enter your email and we will send you a 6-digit code." size={52}>
      <form onSubmit={send} style={{ display: 'contents' }}>
        <label className="field"><Icon name="mail" size={18} /><input type="email" placeholder="Email Address" aria-label="Email address" value={email} onChange={(x) => setEmail(x.target.value)} required /></label>
        <Err>{error}</Err>
        <button className="btn btn-gold btn-block" disabled={busy} type="submit">{busy ? 'Please wait…' : 'Send code'}</button>
      </form>
      <div className="foot"><Link href="/login">Back to login</Link></div>
    </Card>
  ) : (
    <Card title="Set a new password" sub={`Enter the code we sent to ${e} and choose a new password.`} size={52}>
      <form onSubmit={reset} style={{ display: 'contents' }}>
        <label className="field"><Icon name="lock" size={18} /><input inputMode="numeric" maxLength={6} placeholder="6-digit code" aria-label="Code" value={code} onChange={(x) => setCode(x.target.value.replace(/\D/g, ''))} required /></label>
        <label className="field"><Icon name="lock" size={18} /><input type="password" placeholder="New password" aria-label="New password" value={pw} onChange={(x) => setPw(x.target.value)} autoComplete="new-password" required /></label>
        <label className="field"><Icon name="lock" size={18} /><input type="password" placeholder="Confirm new password" aria-label="Confirm new password" value={pw2} onChange={(x) => setPw2(x.target.value)} autoComplete="new-password" required /></label>
        <Err>{error}</Err>
        <button className="btn btn-gold btn-block" disabled={busy} type="submit">{busy ? 'Please wait…' : 'Save new password'}</button>
      </form>
    </Card>
  );
}

export function ChangePasswordForm() {
  const { me, ready, logout } = useAuth();
  const router = useRouter();
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (ready && !me) { router.replace('/login'); return null; }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault(); setBusy(true); setError(null);
    try {
      await post('/auth/change-password', { currentPassword: cur, newPassword: pw, confirmPassword: pw2 });
      await logout();
      router.replace('/login');
    } catch (x) { setError(msg(x)); } finally { setBusy(false); }
  }
  return (
    <Card title="Choose a new password" sub={me?.mustChangePassword ? 'For your security, set your own password before you continue.' : 'Enter your current password and a new one.'} size={52}>
      <form onSubmit={submit} style={{ display: 'contents' }}>
        <label className="field"><Icon name="lock" size={18} /><input type="password" placeholder="Current password" aria-label="Current password" value={cur} onChange={(x) => setCur(x.target.value)} required /></label>
        <label className="field"><Icon name="lock" size={18} /><input type="password" placeholder="New password" aria-label="New password" value={pw} onChange={(x) => setPw(x.target.value)} autoComplete="new-password" required /></label>
        <label className="field"><Icon name="lock" size={18} /><input type="password" placeholder="Confirm new password" aria-label="Confirm new password" value={pw2} onChange={(x) => setPw2(x.target.value)} autoComplete="new-password" required /></label>
        <Err>{error}</Err>
        <button className="btn btn-gold btn-block" disabled={busy} type="submit">{busy ? 'Please wait…' : 'Save and log in again'}</button>
      </form>
    </Card>
  );
}
