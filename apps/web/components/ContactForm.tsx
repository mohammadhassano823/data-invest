'use client';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icons';
import { ApiError, get, post } from '@/lib/api';

export default function ContactForm() {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ field?: string; message: string } | null>(null);
  const [token, setToken] = useState('');
  useEffect(() => { void get<{ token: string }>('/public/contact-token').then((r) => setToken(r.token)).catch(() => undefined); }, []);
  if (sent) {
    return (
      <div className="form-card done">
        <span className="ico"><Icon name="check" size={34} stroke={2} /></span>
        <h3>Thank you</h3>
        <p>We have your message and will reply by email.</p>
      </div>
    );
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null); setBusy(true);
    const f = new FormData(e.currentTarget);
    try {
      await post('/public/contact', { name: f.get('name'), email: f.get('email'), phone: f.get('phone') || undefined, message: f.get('message'), website: f.get('website') || undefined, token });
      setSent(true);
    } catch (x) { setErr(x instanceof ApiError ? { field: x.field, message: x.message } : { message: 'Could not send. Please try again.' }); } finally { setBusy(false); }
  }
  const e = (f: string) => (err?.field === f ? <div className="err">{err.message}</div> : null);
  return (
    <form className="form-card" onSubmit={submit} noValidate>
      <h3>Send us a message</h3>
      <label className="lbl">Full name<input name="name" required minLength={2} placeholder="Your name" />{e('name')}</label>
      <label className="lbl">Email<input name="email" required type="email" placeholder="you@example.com" />{e('email')}</label>
      <label className="lbl">Phone (optional)<input name="phone" type="tel" placeholder="+60 12-345 6789" />{e('phone')}</label>
      <label className="lbl">Message<textarea name="message" required rows={5} minLength={10} placeholder="How can we help?" />{e('message')}</label>
      <input className="hp" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      {err && !err.field ? <div className="form-error" role="alert">{err.message}</div> : null}
      <button className="btn btn-gold btn-block" type="submit" disabled={busy || !token}>{busy ? 'Sending…' : 'Send Message'}</button>
    </form>
  );
}
