'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Err, Field, Note, Pill } from '@/components/dash/ui';
import { api, download, post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type Prof = { phone: string | null; country: string | null; address: string | null; notifyEmail: boolean; notifyPush: boolean };

export default function Profile() {
  const { me } = useAuth();
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const prof = useLoad<Prof>('/investor/profile');
  const [f, setF] = useState({ address: '', notifyEmail: true, notifyPush: true });
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => { if (prof.data) setF({ address: prof.data.address ?? '', notifyEmail: prof.data.notifyEmail, notifyPush: prof.data.notifyPush }); }, [prof.data]);
  async function save() {
    setErr(null); setSaved(null);
    try { await api('PATCH', '/investor/profile', f); setSaved('Saved.'); await prof.reload(); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save.'); }
  }
  async function closeAccount() {
    if (!confirm('Close your account? You must have no money in the wallet and no running investments. Financial records are kept as the law requires.')) return;
    setErr(null); setMsg(null);
    try { const r = await post('/me/close-account', { confirm: true }); setMsg(r.message); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not send.'); }
  }
  return (
    <DashboardShell title="Profile" role="INVESTOR" nav={investorNav}>
      <section className="panel page-stack">
        <div className="kv">
          <div><span>Name</span><b>{me?.investor?.fullName}</b></div>
          <div><span>Email</span><b>{me?.email}</b></div>
          <div><span>Identity check</span><Pill text={me?.investor?.kycStatus ?? ''} /></div>
          <div><span>Account</span><Pill text={me?.status ?? ''} /></div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link className="btn" href="/investor/kyc">Identity check</Link>
          <Link className="btn" href="/investor/bank">Bank accounts</Link>
          <Link className="btn" href="/change-password">Change password</Link>
          <Link className="btn" href="/security">Sessions and sign-in history</Link>
        </div>
        <h2>Contact details and messages</h2>
        <small style={{ color: 'var(--muted)' }}>Name, ID and phone can only be changed through Support, so your identity check stays valid.</small>
        <Field label="Address"><textarea rows={2} maxLength={300} value={f.address} onChange={(x) => setF({ ...f, address: x.target.value })} /></Field>
        <label className="agree"><input type="checkbox" checked={f.notifyEmail} onChange={(x) => setF({ ...f, notifyEmail: x.target.checked })} /> <span>Send me updates by email</span></label>
        <label className="agree"><input type="checkbox" checked={f.notifyPush} onChange={(x) => setF({ ...f, notifyPush: x.target.checked })} /> <span>Send me updates on my phone</span></label>
        <div><button className="btn btn-gold" onClick={save}>Save changes</button></div>
        <Note>{saved}</Note>
        <Err>{err}</Err><Note>{msg}</Note>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => download('/me/data-export', 'my-data.json').catch((e) => setErr(e.message))}>Download my data</button>
          <button className="btn" onClick={closeAccount}>Close my account</button>
        </div>
      </section>
    </DashboardShell>
  );
}
