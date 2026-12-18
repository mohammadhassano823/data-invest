import { GroupedBars } from '@/components/Charts';
import DashboardShell from '@/components/DashboardShell';
import { Icon } from '@/components/Icons';

export const metadata = { title: 'Agent Dashboard – DataInvest' };

const nav = [
  { icon: 'home', label: 'Dashboard', active: true }, { icon: 'users', label: 'My Customers' },
  { icon: 'share', label: 'Referrals' }, { icon: 'coin', label: 'Commission' },
  { icon: 'chart', label: 'Reports' }, { icon: 'user', label: 'Profile' },
];

export default function Agent() {
  return (
    <DashboardShell title="Agent Dashboard" userName="Agent Ali" initials="AA" nav={nav}>
      <div className="cards c3">
        <div className="kpi t-blue"><span className="ico"><Icon name="users" size={22} /></span><div><b>120</b><span>Total Customers</span></div></div>
        <div className="kpi t-mint"><span className="ico"><Icon name="user" size={22} /></span><div><b>45</b><span>Active Customers</span></div></div>
        <div className="kpi t-sand"><span className="ico"><Icon name="coin" size={22} /></span><div><b>RM 3,200</b><span>Total Commission</span></div></div>
      </div>
      <div className="grid-2">
        <section className="panel">
          <h2>Referral Performance</h2>
          <GroupedBars labels={['Sep', 'Oct', 'Nov', 'Dec', 'Apr']} series={[[12, 18, 24, 20, 28], [8, 14, 18, 26, 22]]} colors={['#168BFF', '#FFC34D']} max={30} />
        </section>
        <section className="panel">
          <h2>Your Referral Code</h2>
          <div className="ref-code"><b>AGT2587</b><span style={{ color: '#0757B8', fontSize: 12, fontWeight: 600, display: 'flex', gap: 6, alignItems: 'center' }}><Icon name="copy" size={14} /> Copy</span></div>
          <button className="share-btn"><Icon name="share" size={16} /> Share Link</button>
        </section>
      </div>
      <section className="panel" style={{ marginTop: 16 }}>
        <div className="panel-head"><h2>Recent Referrals</h2><a href="#" style={{ color: '#0757B8', fontSize: 12, fontWeight: 600 }}>View All &gt;</a></div>
        <div className="tx" style={{ marginTop: 10 }}><span><b style={{ color: 'inherit' }}>Ayesha Khan</b></span><span>15 Dec 2026</span><b>+RM 500</b></div>
      </section>
    </DashboardShell>
  );
}
