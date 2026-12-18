import { AreaChart } from '@/components/Charts';
import DashboardShell from '@/components/DashboardShell';
import { Icon } from '@/components/Icons';

export const metadata = { title: 'Investor Dashboard – DataInvest' };

const nav = [
  { icon: 'home', label: 'Dashboard', active: true }, { icon: 'chart', label: 'My Investments' },
  { icon: 'deposit', label: 'Deposit' }, { icon: 'withdraw', label: 'Withdraw' },
  { icon: 'history', label: 'Transaction History' }, { icon: 'user', label: 'Profile' },
  { icon: 'support', label: 'Support' },
];

export default function Investor() {
  return (
    <DashboardShell title="Investor Dashboard" userName="Ahmad Khan" initials="AK" nav={nav}>
      <div className="cards c4">
        <div className="kpi t-mint"><span className="ico"><Icon name="wallet" size={22} /></span><div><b>RM 2,580</b><span>Wallet Balance</span></div></div>
        <div className="kpi t-blue"><span className="ico"><Icon name="chart" size={22} /></span><div><b>RM 1,000</b><span>Total Invested</span></div></div>
        <div className="kpi t-sand"><span className="ico"><Icon name="coin" size={22} /></span><div><b>RM 800</b><span>Total Profit</span></div></div>
        <div className="kpi t-sky"><span className="ico"><Icon name="plans" size={22} /></span><div><b>1</b><span>Active Plan</span></div></div>
      </div>
      <div className="grid-2">
        <section className="panel">
          <div className="panel-head"><h2>Investment Overview</h2><span className="select">6 Months <Icon name="down" size={12} /></span></div>
          <AreaChart labels={['Dec', 'Jan', 'Feb', 'Mar', 'Apr']} values={[12, 18, 16, 25, 35]} ticks={[0, 5, 10, 25, 35]} />
        </section>
        <section className="panel">
          <h2>Upcoming Return</h2>
          <div className="return-box">
            <span className="ico"><Icon name="calendar" size={22} /></span>
            <div><b>12 Jan 2027</b><span>(28 Days)</span></div>
          </div>
          <div className="countdown"><b>27 Days</b><span>Left</span></div>
          <div className="tx-head"><span>Recent Transactions</span><a href="#">View All &gt;</a></div>
          <div className="tx"><span>Investment Purchase</span><b>+RM 1,000</b></div>
        </section>
      </div>
    </DashboardShell>
  );
}
