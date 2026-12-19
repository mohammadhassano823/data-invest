'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Spinner } from '@/components/dash/ui';
import { niceDate, post } from '@/lib/api';
import { investorNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type N = { id: string; type: string; title: string; message: string; link: string | null; read: boolean; createdAt: string };
const TYPES = ['KYC', 'DEPOSIT', 'WITHDRAWAL', 'INVESTMENT', 'RETURN', 'COMMISSION', 'SECURITY', 'SUPPORT', 'ANNOUNCEMENT', 'SYSTEM'];

export default function Notifications() {
  const [unread, setUnread] = useState(false); const [type, setType] = useState('');
  const l = useLoad<{ unread: number; items: N[] }>(`/notifications?${unread ? 'unread=1&' : ''}${type ? `type=${type}` : ''}`);
  return (
    <DashboardShell title="Notifications" role="INVESTOR" nav={investorNav}>
      <div className="toolbar">
        <label><input type="checkbox" checked={unread} onChange={(e) => setUnread(e.target.checked)} /> Unread only</label>
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Type"><option value="">All types</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        {unread || type ? <button className="btn" onClick={() => { setUnread(false); setType(''); }}>Clear filters</button> : null}
        <button className="btn" onClick={async () => { await post('/notifications/read-all'); await l.reload(); }}>Mark all as read</button>
      </div>
      <Err>{l.error}</Err>{l.busy && !l.data ? <Spinner /> : null}
      <section className="panel">
        {l.data?.items.length === 0 ? <Empty>No notifications.</Empty> : l.data?.items.map((n) => (
          <a key={n.id} href={n.link ?? '#'} className={n.read ? 'bell-item' : 'bell-item unread'} style={{ display: 'block', padding: '12px 4px', borderBottom: '1px solid var(--line)' }} onClick={() => { void post(`/notifications/${n.id}/read`); }}>
            <b>{n.title}</b> <small style={{ color: 'var(--muted)' }}>· {niceDate(n.createdAt)} · {n.read ? 'read' : 'unread'}</small>
            <div>{n.message}</div>
          </a>
        ))}
      </section>
    </DashboardShell>
  );
}
