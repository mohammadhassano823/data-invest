'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Err, Note, Pill } from '@/components/dash/ui';
import { api, niceDate, post, upload } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type S = { editable: string[]; values: Record<string, string | number> };
type Rc = { id: string; ranAt: string; ok: boolean; details: { cash: string; owedToInvestors: string; problems: string[] } };
const NAME: Record<string, string> = {
  'company.name': 'Company name', 'company.address': 'Address', 'company.phone': 'Phone', 'company.email': 'Email (enquiries are sent here)', 'company.officeHours': 'Office hours', 'company.mapLink': 'Map link', 'company.registrationNumber': 'Company registration number', 'company.licenceDetails': 'Licence details (only what the client supplied)', 'company.mission': 'Mission',
  'business.activity': 'What the business does', 'business.type': 'Business type (ONLINE, OFFLINE or BOTH)', 'business.website': 'Business website', 'business.location': 'Where the business is', 'business.useOfFunds': 'How investors\' money is used', 'business.howProfitIsMade': 'How profit is made', 'business.risks': 'Main risks',
  'money.withdrawalMin': 'Smallest withdrawal (RM)', 'money.withdrawalMax': 'Largest withdrawal (RM, 0 = no limit)', 'money.withdrawalFee': 'Withdrawal fee (RM)', 'money.withdrawalProcessingText': 'Processing time shown to investors', 'money.unpaidExpiryHours': 'Hours before an unpaid request expires',
  'investments.coolingOffDays': 'Days an investor can cancel after activation (0 = never)', 'support.complaintDays': 'Days to answer a complaint',
  'security.otpMinutes': 'Minutes a code stays valid', 'security.otpMaxTries': 'Tries allowed for a code', 'security.sessionDays': 'Days a login lasts', 'security.loginMaxTries': 'Wrong passwords before lock', 'security.lockMinutes': 'Minutes an account stays locked',
  'messages.emailFooter': 'Email footer text', 'messages.otpSubject': 'Subject of the code email',
  'system.maintenanceNotice': 'Maintenance notice shown to everyone', 'system.minAppVersion': 'Oldest allowed app version',
};
const GROUPS: [string, string[]][] = [
  ['Company', ['company.name', 'company.address', 'company.phone', 'company.email', 'company.officeHours', 'company.mapLink', 'company.registrationNumber', 'company.licenceDetails', 'company.mission']],
  ['Business shown to investors', ['business.activity', 'business.type', 'business.website', 'business.location', 'business.useOfFunds', 'business.howProfitIsMade', 'business.risks']],
  ['Money', ['money.withdrawalMin', 'money.withdrawalMax', 'money.withdrawalFee', 'money.withdrawalProcessingText', 'money.unpaidExpiryHours', 'investments.coolingOffDays', 'support.complaintDays']],
  ['Security', ['security.otpMinutes', 'security.otpMaxTries', 'security.loginMaxTries', 'security.lockMinutes', 'security.sessionDays']],
  ['Messages', ['messages.otpSubject', 'messages.emailFooter']],
  ['System', ['system.maintenanceNotice', 'system.minAppVersion']],
];

export default function Settings() {
  const s = useLoad<S>('/admin/settings');
  const rc = useLoad<Rc[]>('/admin/reconciliation');
  const q = useLoad<{ id: string; email: string; role: string; closureRequestedAt: string }[]>('/admin/closure-requests');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(null); setOk(null); try { await fn(); setOk(done); await Promise.all([s.reload(), rc.reload(), q.reload()]); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); } };
  function change(key: string, cur: string | number) {
    const v = prompt(`${NAME[key] ?? key}\nNow: ${cur}\nNew value:`); if (v === null) return;
    const reason = prompt('Why are you changing it?'); if (!reason) return;
    void run(() => post('/admin/settings', { key, value: typeof cur === 'number' ? Number(v) : v, reason }), 'Saved.');
  }
  return (
    <DashboardShell title="Settings & Checks" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? s.error}</Err><Note>{ok}</Note>
      {GROUPS.map(([title, keys]) => (
        <section className="panel" style={{ marginBottom: 18 }} key={title}>
          <h2>{title}</h2>
          <div className="dtable-wrap"><table className="dtable"><tbody>
            {keys.filter((k) => s.data?.editable.includes(k)).map((k) => <tr key={k}><td>{NAME[k] ?? k}</td><td style={{ maxWidth: 360, wordBreak: 'break-word' }}><b>{String(s.data!.values[k]) || '—'}</b></td><td><button className="btn" style={{ padding: '4px 12px' }} onClick={() => change(k, s.data!.values[k]!)}>Change</button></td></tr>)}
          </tbody></table></div>
          {title === 'Company' ? <div className="toolbar" style={{ marginTop: 10 }}><label className="btn">Upload logo<input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(() => upload('/admin/settings/logo', f), 'Logo saved.'); }} /></label></div> : null}
          {title === 'Messages' ? <div className="toolbar" style={{ marginTop: 10 }}><button className="btn" onClick={() => run(async () => { const r = await api<{ sent: boolean; to: string }>('POST', '/admin/settings/test-email', {}); if (!r.sent) throw new Error('The test email could not be sent. Check the email server settings.'); setOk(`Test email sent to ${r.to}.`); }, 'Test email sent.')}>Send test email</button></div> : null}
        </section>
      ))}
      <small style={{ color: 'var(--muted)', display: 'block', marginBottom: 18 }}>Every change is saved with your reason and the old value. A change in fees or limits affects only new requests. Real-money mode, shares and commission have their own guarded switches.</small>
      <section className="panel" style={{ marginBottom: 18 }}>
        <h2>Nightly books check</h2>
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>Every night the system checks that the bank cash equals what investors are owed, no balance is negative, and every balance matches its records.</p>
        <button className="btn btn-gold" onClick={() => run(() => post('/admin/reconciliation/run'), 'Check finished.')}>Run it now</button>
        {rc.data?.map((r) => <div key={r.id} style={{ borderTop: '1px solid var(--line)', padding: '8px 0' }}><Pill text={r.ok ? 'OK' : 'PROBLEM'} /> {niceDate(r.ranAt)} · cash {r.details.cash} · owed {r.details.owedToInvestors}{r.details.problems.map((p) => <div key={p} className="lossc">{p}</div>)}</div>)}
      </section>
      <section className="panel">
        <h2>Accounts asking to close</h2>
        {q.data?.length === 0 ? <p style={{ color: 'var(--muted)' }}>None.</p> : q.data?.map((u) => (
          <div key={u.id} style={{ borderTop: '1px solid var(--line)', padding: '8px 0', display: 'flex', justifyContent: 'space-between' }}>
            <span>{u.email} ({u.role}) · asked {niceDate(u.closureRequestedAt)}</span>
            <button className="btn" onClick={() => { if (confirm(`Close ${u.email} and remove the personal details? Money records stay.`)) void run(() => post(`/admin/closure-requests/${u.id}/complete`), 'Account closed.'); }}>Close and remove details</button>
          </div>
        ))}
      </section>
    </DashboardShell>
  );
}
