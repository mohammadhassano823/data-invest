'use client';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Err, Note, Spinner } from '@/components/dash/ui';
import { agentNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

export default function Referral() {
  const p = useLoad<{ status: string; referralCode: string | null }>('/agent/profile');
  const s = useLoad<{ customers: number }>(p.data?.status === 'APPROVED' ? '/agent/summary' : null);
  const [qr, setQr] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const code = p.data?.referralCode;
  const link = typeof window !== 'undefined' && code ? `${window.location.origin}/register?ref=${code}` : '';
  const agentLink = typeof window !== 'undefined' && code ? `${window.location.origin}/agent-apply?ref=${code}` : '';
  useEffect(() => { if (link) void QRCode.toDataURL(link, { width: 280, margin: 2 }).then(setQr); }, [link]);
  const copy = (t: string, m: string) => { void navigator.clipboard.writeText(t); setMsg(m); };
  return (
    <DashboardShell title="Referral" role="AGENT" nav={agentNav}>
      <Err>{p.error}</Err><Note>{msg}</Note>{p.busy && !p.data ? <Spinner /> : null}
      {p.data && !code ? <section className="panel"><p>Your referral code appears here after an admin approves your application.</p></section> : null}
      {code ? (
        <div className="grid-2">
          <section className="panel page-stack">
            <h2>Your referral code</h2>
            <div className="ref-code"><b>{code}</b></div>
            <p style={{ wordBreak: 'break-all', color: 'var(--muted)' }}>{link}</p>
            <p>Registrations through your code: <b>{s.data?.customers ?? '—'}</b></p>
            <div className="toolbar">
              <button className="btn btn-gold" onClick={() => copy(code, 'Code copied.')}>Copy code</button>
              <button className="btn" onClick={() => copy(link, 'Link copied.')}>Copy link</button>
              {typeof navigator !== 'undefined' && 'share' in navigator ? <button className="btn" onClick={() => void navigator.share({ title: 'Join me', url: link })}>Share</button> : null}
            </div>
            <small style={{ color: 'var(--muted)' }}>You cannot refer yourself. If your account is suspended, your existing customers stay linked but the code stops working.</small>
          </section>
          <section className="panel page-stack">
            <h2>Invite another agent</h2>
            <p style={{ color: 'var(--muted)' }}>An agent who joins with this link is linked to you. When their customers invest, you earn a referral commission, as set by the company. One level only.</p>
            <p style={{ wordBreak: 'break-all', color: 'var(--muted)' }}>{agentLink}</p>
            <div className="toolbar"><button className="btn btn-gold" onClick={() => copy(agentLink, 'Agent invitation link copied.')}>Copy invitation link</button></div>
          </section>
          <section className="panel page-stack" style={{ textAlign: 'center' }}>
            <h2>QR code</h2>
            {qr ? <img src={qr} alt="Referral QR code" width={280} height={280} style={{ margin: '0 auto' }} /> : <Spinner />}
            <a className="btn" href={qr} download={`referral-${code}.png`} style={{ width: 'fit-content', margin: '0 auto' }}>Download QR code</a>
          </section>
        </div>
      ) : null}
    </DashboardShell>
  );
}
