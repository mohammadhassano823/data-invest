import { Icon } from '@/components/Icons';
import { LogoMark } from '@/components/Logo';
/** Sample figures for this design preview only. They are not real plans. */
const plans = [
  { name: 'Sample Plan A', amount: 'RM 100', profit: 'RM 80', roi: '80%', days: 28 },
  { name: 'Sample Plan B', amount: 'RM 1,000', profit: 'RM 800', roi: '80%', days: 60, popular: true },
];

export function Welcome() {
  return (
    <div className="m-welcome">
      <div className="m-welcome-photo" />
      <div className="m-welcome-inner">
        <LogoMark size={54} />
        <h2>DataNexaPro</h2>
        <p>Invest Today... Prosper Tomorrow</p>
        <div className="m-dots"><i className="on" /><i /><i /></div>
        <button className="m-btn gold">Get Started</button>
        <button className="m-btn ghost">I already have an account</button>
      </div>
    </div>
  );
}

export function LoginScreen() {
  return (
    <div className="m-pad">
      <div className="m-center"><LogoMark size={44} onLight /><h3>Welcome Back!</h3><small>Sign in to your account</small></div>
      <label className="m-field"><Icon name="mail" size={16} /><span>Email Address</span></label>
      <label className="m-field"><Icon name="lock" size={16} /><span>Password</span><Icon name="eye" size={16} /></label>
      <div className="m-row"><span>☑ Remember me</span><b className="link">Forgot?</b></div>
      <button className="m-btn gold">Login</button>
      <div className="m-or">or</div>
      <button className="m-btn outline">Use Face ID / Fingerprint</button>
      <div className="m-foot">New here? <b className="link">Create account</b></div>
    </div>
  );
}

export function HomeScreen() {
  return (
    <div className="m-pad">
      <div className="m-top"><div><small>Good morning</small><h3>Ahmad Khan</h3></div><span className="m-bell"><Icon name="bell" size={18} /></span></div>
      <div className="m-balance">
        <small>Wallet Balance</small>
        <b>RM 2,580.00</b>
        <div className="m-actions">
          <span><Icon name="deposit" size={16} />Deposit</span>
          <span><Icon name="withdraw" size={16} />Withdraw</span>
          <span><Icon name="plans" size={16} />Invest</span>
        </div>
      </div>
      <div className="m-kpis">
        <div className="blue"><small>Total Invested</small><b>RM 1,000</b></div>
        <div className="gold"><small>Total Profit</small><b>RM 800</b></div>
      </div>
      <div className="m-card">
        <div className="m-card-h"><b>Upcoming Return</b><span className="link">View</span></div>
        <div className="m-ret"><span className="ico"><Icon name="calendar" size={18} /></span><div><b>12 Jan 2027</b><small>28 days plan</small></div><em>27 days left</em></div>
        <div className="m-prog"><i style={{ width: '4%' }} /></div>
      </div>
      <div className="m-card">
        <div className="m-card-h"><b>Recent Activity</b><span className="link">All</span></div>
        <div className="m-li"><span>Investment Purchase</span><b className="pos">+RM 1,000</b></div>
        <div className="m-li"><span>Deposit</span><b className="pos">+RM 1,000</b></div>
      </div>
    </div>
  );
}

export function PlansScreen() {
  return (
    <div className="m-pad">
      <h3 className="m-title">Investment Plans</h3>
      <small>Sample screen only. Figures are examples, not a promise of returns.</small>
      {plans.map((p) => (
        <div key={p.name} className={`m-plan ${p.popular ? 'pop' : ''}`}>
          {p.popular && <em className="m-pop">Popular</em>}
          <b>{p.name}</b>
          <div className="amt">{p.amount}</div>
          <small>Profit {p.profit} · ROI {p.roi} · {p.days} days</small>
          <button className="m-btn gold sm">Invest Now</button>
        </div>
      ))}
    </div>
  );
}

export function ConfirmScreen() {
  return (
    <div className="m-pad">
      <h3 className="m-title">Confirm Investment</h3>
      <div className="m-card">
        <div className="m-li"><span>Plan</span><b>Daily Profit Plan</b></div>
        <div className="m-li"><span>You invest</span><b>RM 100</b></div>
        <div className="m-li"><span>Profit</span><b>RM 80</b></div>
        <div className="m-li total"><span>You receive</span><b>RM 180</b></div>
        <div className="m-li"><span>Start date</span><b>15 Dec 2026</b></div>
        <div className="m-li"><span>Maturity date</span><b>12 Jan 2027</b></div>
        <div className="m-li"><span>Paid</span><b>At maturity</b></div>
      </div>
      <p className="m-note">Returns are projections, not guaranteed. These terms are saved for your investment and cannot change.</p>
      <label className="m-check">☑ I accept the plan terms</label>
      <button className="m-btn gold">Confirm Investment</button>
    </div>
  );
}

export function InvestmentsScreen() {
  const rows = [['Daily Profit Plan', 'RM 100', '12 Jan 2027', 4], ['Premium Growth Plan', 'RM 1,000', '14 Feb 2027', 35]] as const;
  return (
    <div className="m-pad">
      <h3 className="m-title">My Investments</h3>
      <div className="m-seg"><span className="on">Active</span><span>Matured</span></div>
      {rows.map(([n, a, d, pr]) => (
        <div className="m-card" key={n}>
          <div className="m-card-h"><b>{n}</b><span className="m-badge">Active</span></div>
          <div className="m-li"><span>Amount</span><b>{a}</b></div>
          <div className="m-li"><span>Matures</span><b>{d}</b></div>
          <div className="m-prog"><i style={{ width: `${pr}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

export function DepositScreen() {
  return (
    <div className="m-pad">
      <h3 className="m-title">Deposit</h3>
      <small>Amount</small>
      <div className="m-amount">RM 500</div>
      <div className="m-chips"><span>100</span><span>500</span><span>1,000</span><span>2,000</span></div>
      <small>Payment method</small>
      <div className="m-card sel"><div className="m-li"><span>Online banking (FPX)</span><b>●</b></div></div>
      <div className="m-card"><div className="m-li"><span>Bank transfer</span><b>○</b></div></div>
      <div className="m-card"><div className="m-li"><span>Card</span><b>○</b></div></div>
      <button className="m-btn gold">Continue</button>
    </div>
  );
}

export function ProfileScreen() {
  const items = [['user', 'Personal details'], ['shield', 'Identity verification'], ['wallet', 'Bank accounts'], ['lock', 'Security & login'], ['bell', 'Notifications'], ['support', 'Help & support']];
  return (
    <div className="m-pad">
      <div className="m-center"><span className="m-avatar">AK</span><h3>Ahmad Khan</h3><small>ahmad@example.com</small><span className="m-badge ok">Verified</span></div>
      <div className="m-card">
        {items.map(([i, t]) => (
          <div className="m-li menu" key={t}><span><Icon name={i} size={16} /> {t}</span><b>›</b></div>
        ))}
      </div>
      <button className="m-btn outline">Log out</button>
    </div>
  );
}
