import Link from 'next/link';
import { Icon } from '@/components/Icons';
import { plans } from '@/lib/data';

export default function PlanCards() {
  return (
    <div className="plan-grid">
      {plans.map((p) => (
        <article key={p.name} className={`plan-card ${p.popular ? 'popular' : ''}`}>
          {p.popular && <span className="badge-pop">Popular</span>}
          <div className="name">{p.name}</div>
          <div className="amount">{p.amount}</div>
          <div className="meta">Profit: <b>{p.profit}</b> &nbsp;|&nbsp; ROI: <b>{p.roi}</b></div>
          <div className="meta" style={{ marginTop: 8 }}>Duration: {p.days} Days</div>
          <Link href="/register" className="btn btn-gold">Invest Now <Icon name="arrow" size={15} /></Link>
        </article>
      ))}
    </div>
  );
}
