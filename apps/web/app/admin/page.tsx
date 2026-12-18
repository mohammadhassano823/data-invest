import { GroupedBars } from '@/components/Charts';
import DashboardShell from '@/components/DashboardShell';
import { Icon } from '@/components/Icons';

export const metadata = { title: 'Super Admin Dashboard – DataInvest' };

const nav = [
  { icon: 'home', label: 'Dashboard', active: true }, { icon: 'users', label: 'Users' },
  { icon: 'plans', label: 'Investment Plans' }, { icon: 'swap', label: 'Transactions' },
  { icon: 'chart', label: 'Reports' }, { icon: 'settings', label: 'Settings' },
  { icon: 'content', label: 'Content Management' },
];

export default function Admin() {
  return (
    <DashboardShell title="Super Admin Dashboard" userName="Super Admin" initials="SA" nav={nav}>
      <div className="cards c4">
        <div className="kpi t-mint"><span className="ico"><Icon name="users" size={22} /></span><div><b>5,280</b><span>Total Users</span></div></div>
        <div className="kpi t-blue"><span className="ico"><Icon name="wallet" size={22} /></span><div><b>RM 98M</b><span>Total Investment</span></div></div>
        <div className="kpi t-sand"><span className="ico"><Icon name="coin" size={22} /></span><div><b>RM 12M</b><span>Total Profit</span></div></div>
        <div className="kpi t-sky"><span className="ico"><Icon name="check" size={22} /></span><div><b>98%</b><span>Success Rate</span></div></div>
      </div>
      <div className="grid-2">
        <section className="panel">
          <div className="panel-head">
            <h2>Financial Overview</h2>
            <div className="legend"><span><i style={{ background: '#168BFF' }} />Investment</span><span><i style={{ background: '#FFC34D' }} />Profit</span></div>
          </div>
          <GroupedBars labels={['Oct', 'Nov', 'Dec', 'Jan', 'Feb']} series={[[20, 26, 22, 34, 30], [10, 14, 18, 24, 26]]} colors={['#168BFF', '#FFC34D']} max={40} />
        </section>
        <section className="panel">
          <div className="panel-head"><h2>Investment Models</h2><button className="manage-btn">Manage Plans</button></div>
          <div style={{ marginTop: 8 }}>
            {['Daily Profit Plan', 'Premium Plan', 'Mega Plan'].map((n) => (
              <div className="model-row" key={n}><span>{n}</span><span className="pill pill-green">Active</span></div>
            ))}
          </div>
        </section>
      </div>
      <section className="panel" style={{ marginTop: 16 }}>
        <div className="panel-head"><h2>Recent Activities</h2><a href="#" style={{ color: '#0757B8', fontSize: 12, fontWeight: 600 }}>View All &gt;</a></div>
        <div className="tx" style={{ marginTop: 10 }}><span>New Investment by John Doe</span><b>+RM 1,000</b><span style={{ color: '#536A8A' }}>15 Dec 2026</span></div>
      </section>
    </DashboardShell>
  );
}
