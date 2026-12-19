'use client';
import Link from 'next/link';
import Logo from '@/components/Logo';
import { Icon } from '@/components/Icons';
import { useSite } from '@/lib/site';

export default function SiteFooter() {
  const s = useSite();
  const c = s?.company;
  return (
    <footer className="site-footer">
      <div className="footer-grid">
        <div>
          <Logo size={38} />
          <p className="footer-about">Invest Today... Prosper Tomorrow. A simple, transparent way to put your money to work with clear terms and clear dates.</p>
          {c?.registrationNumber ? <p className="footer-about">Company registration: {c.registrationNumber}</p> : null}
          {c?.licenceDetails ? <p className="footer-about">{c.licenceDetails}</p> : null}
        </div>
        <div>
          <h4>Company</h4>
          <Link href="/about">About Us</Link>
          <Link href="/plans">Investment Plans</Link>
          <Link href="/how-it-works">How It Works</Link>
          <Link href="/shareholders">Shareholders</Link>
          <Link href="/faq">FAQ</Link>
          <Link href="/mobile">Mobile App</Link>
        </div>
        <div>
          <h4>Legal</h4>
          <Link href="/terms">Terms &amp; Conditions</Link>
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/risk-disclosure">Risk Disclosure</Link>
        </div>
        <div>
          <h4>Contact</h4>
          {c?.address ? <span className="fi"><Icon name="plans" size={16} /> {c.address}</span> : null}
          {c?.email ? <span className="fi"><Icon name="mail" size={16} /> {c.email}</span> : null}
          {c?.phone ? <span className="fi"><Icon name="phone" size={16} /> {c.phone}</span> : null}
          {c?.officeHours ? <span className="fi"><Icon name="headset" size={16} /> {c.officeHours}</span> : null}
          <Link href="/contact" className="btn btn-gold footer-btn">Contact Us</Link>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} {c?.name || 'DataInvest'}. All rights reserved.</span>
        <span><b>Risk notice:</b> returns shown are projected and not guaranteed. Investing involves risk, including loss of money.</span>
      </div>
    </footer>
  );
}
