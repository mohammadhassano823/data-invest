'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Err, Note, Pill, Spinner } from '@/components/dash/ui';
import { post } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type S = { id: string; email: string; phone: string; role: string; status: string; twoFactor: boolean; lastLoginAt: string | null };

export default function Staff() {
  const l = useLoad<S[]>('/admin/staff');
  const ips = useLoad<{ ips: string[]; yourIp: string }>('/admin/security/ip-allowlist');
  const [f, setF] = useState({ email: '', phone: '+60', role: 'SUPER_ADMIN' });
  const [list, setList] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [created, setCreated] = useState<{ email: string; temporaryPassword: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setOk(null); try { await fn(); setOk(done); await Promise.all([l.reload(), ips.reload()]); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); } };
  const shown = list ?? (ips.data?.ips ?? []).join('\n');
  return (
    <DashboardShell title="Staff & Access" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? l.error}</Err><Note>{ok}</Note>{l.busy && !l.data ? <Spinner /> : null}
      <section className="panel" style={{ marginBottom: 18 }}>
        <h2>Staff accounts</h2>
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>A second admin lets two people approve money steps. An auditor can read everything but change nothing.</p>
        <div className="dtable-wrap"><table className="dtable"><thead><tr><th>Email</th><th>Role</th><th>Status</th><th>Authenticator</th><th>Last login</th><th /></tr></thead><tbody>
          {l.data?.map((s) => <tr key={s.id}><td>{s.email}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{s.phone}</div></td><td>{s.role === 'AUDITOR' ? 'Auditor (read only)' : 'Admin'}</td><td><Pill text={s.status} /></td><td>{s.twoFactor ? 'On' : 'Off'}</td><td>{s.lastLoginAt ? new Date(s.lastLoginAt).toLocaleString('en-GB') : '—'}</td>
            <td>{s.status === 'ACTIVE' ? <button className="btn" style={{ padding: '4px 10px' }} onClick={() => { if (confirm(`Turn off ${s.email}? They are signed out at once.`)) void run(() => post(`/admin/staff/${s.id}/disable`), 'Account turned off.'); }}>Turn off</button> : null}</td></tr>)}
        </tbody></table></div>
        <form className="dform" style={{ maxWidth: 460, marginTop: 14 }} onSubmit={(e) => { e.preventDefault(); void run(async () => setCreated(await post('/admin/staff', f)), 'Account created.'); }}>
          <label>Email<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
          <label>Phone<input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></label>
          <label>Role<select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="SUPER_ADMIN">Admin</option><option value="AUDITOR">Auditor (read only)</option></select></label>
          <button className="btn btn-gold">Create account</button>
        </form>
        {created ? <div className="form-note" style={{ marginTop: 12 }}>Temporary password for {created.email}: <b style={{ fontFamily: 'monospace' }}>{created.temporaryPassword}</b><br />Give it to them in private. It is shown only once and must be changed at the first login.</div> : null}
      </section>
      <section className="panel">
        <h2>Office network only</h2>
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>One network address per line. When the list is not empty, admin and auditor accounts only work from those addresses. Your address now: <b>{ips.data?.yourIp}</b>. Leave empty to allow any network.</p>
        <form className="dform" style={{ maxWidth: 460 }} onSubmit={(e) => { e.preventDefault(); void run(() => post('/admin/security/ip-allowlist', { ips: shown.split(/\s+/).filter(Boolean), reason }), 'Saved.'); }}>
          <label>Allowed addresses<textarea rows={4} value={shown} onChange={(e) => setList(e.target.value)} style={{ font: 'inherit', padding: 10, border: '1.5px solid var(--line)', borderRadius: 10 }} /></label>
          <label>Reason<input value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} required /></label>
          <button className="btn">Save</button>
        </form>
      </section>
    </DashboardShell>
  );
}
