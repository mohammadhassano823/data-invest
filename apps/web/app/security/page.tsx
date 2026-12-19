'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Err, Note, Pill, Spinner } from '@/components/dash/ui';
import { post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { adminNav, agentNav, investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type S = { id: string; device: string | null; ipAddress: string | null; startedAt: string; lastActiveAt: string; current: boolean };
type H = { at: string; ok: boolean; event: string; ipAddress: string | null };
const when = (d: string) => new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export default function Security() {
  const { me } = useAuth();
  const role = me?.role ?? 'INVESTOR';
  const nav = role === 'AGENT' ? agentNav : role === 'INVESTOR' ? investorNav : adminNav;
  const shellRole = role === 'AUDITOR' ? 'SUPER_ADMIN' : role;
  const sessions = useLoad<S[]>('/auth/sessions');
  const history = useLoad<H[]>('/auth/login-history');
  const tfa = useLoad<{ available: boolean; enabled: boolean }>('/auth/2fa');
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setOk(null); try { await fn(); setOk(done); await Promise.all([sessions.reload(), tfa.reload()]); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); } };
  return (
    <DashboardShell title="Security" role={shellRole} nav={nav}>
      <Err>{error}</Err><Note>{ok}</Note>
      {tfa.data?.available ? (
        <section className="panel page-stack" style={{ marginBottom: 18 }}>
          <h2>Authenticator app (two-step login)</h2>
          {tfa.data.enabled ? (
            <>
              <p>Status: <Pill text="ACTIVE" />. You need a 6-digit code from your phone every time you sign in.</p>
              <div className="dform" style={{ maxWidth: 420 }}>
                <label>Password<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
                <label>Current code<input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></label>
                <button className="btn" onClick={() => run(() => post('/auth/2fa/disable', { password: pw, code }), 'Authenticator turned off.')}>Turn off</button>
              </div>
            </>
          ) : setup ? (
            <div className="dform" style={{ maxWidth: 520 }}>
              <p>1. Open Google Authenticator, Microsoft Authenticator or Authy and choose “Enter a setup key”.<br />2. Type this key: <b style={{ fontFamily: 'monospace', letterSpacing: 1 }}>{setup.secret}</b><br />3. Type the 6-digit code the app shows:</p>
              <label>Code<input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></label>
              <button className="btn btn-gold" onClick={() => run(async () => { await post('/auth/2fa/enable', { code }); setSetup(null); setCode(''); }, 'Authenticator turned on.')}>Confirm and turn on</button>
            </div>
          ) : (
            <><p>Status: <Pill text="OFF" />. Turn this on to protect the staff login with your phone.</p><button className="btn btn-gold" style={{ width: 'fit-content' }} onClick={() => run(async () => setSetup(await post('/auth/2fa/setup')), 'Follow the steps below.')}>Set up</button></>
          )}
        </section>
      ) : null}
      <section className="panel" style={{ marginBottom: 18 }}>
        <h2>Where you are signed in</h2>
        {sessions.busy && !sessions.data ? <Spinner /> : null}
        <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Device</th><th>Network address</th><th>Started</th><th>Last active</th><th /></tr></thead><tbody>
          {sessions.data?.map((s) => (
            <tr key={s.id}><td>{(s.device ?? 'Unknown').slice(0, 60)} {s.current ? <Pill text="THIS DEVICE" /> : null}</td><td>{s.ipAddress}</td><td>{when(s.startedAt)}</td><td>{when(s.lastActiveAt)}</td>
              <td>{s.current ? null : <button className="btn" style={{ padding: '4px 10px' }} onClick={() => run(() => post(`/auth/sessions/${s.id}/revoke`), 'Signed out.')}>Sign out</button>}</td></tr>
          ))}
        </tbody></table></div>
        {(sessions.data?.length ?? 0) > 1 ? <button className="btn" style={{ marginTop: 12 }} onClick={() => run(() => post('/auth/sessions/revoke-others'), 'All other devices were signed out.')}>Sign out all other devices</button> : null}
      </section>
      <section className="panel">
        <h2>Recent sign-ins</h2>
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>If you see something you do not recognise, change your password and sign out all other devices.</p>
        <div className="dtable-wrap"><table className="dtable"><thead><tr><th>When</th><th>What happened</th><th>Network address</th></tr></thead><tbody>
          {history.data?.map((h, i) => <tr key={i}><td>{when(h.at)}</td><td className={h.ok ? '' : 'lossc'}>{h.event}</td><td>{h.ipAddress}</td></tr>)}
        </tbody></table></div>
      </section>
    </DashboardShell>
  );
}
