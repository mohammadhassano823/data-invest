import Link from 'next/link';
import Logo from '@/components/Logo';
import { Icon } from '@/components/Icons';

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-grid">
        <div>
          <Logo size={38} />
          <p className="footer-about">Invest Today... Prosper Tomorrow. A simple, transparent way to put your money to work with clear terms and clear dates.</p>
        </div>
        <div>
          <h4>Company</h4>
          <Link href="/about">About Us</Link>
          <Link href="/plans">Investment Plans</Link>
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
          <span className="fi"><Icon name="mail" size={16} /> support@datainvest.example</span>
          <span className="fi"><Icon name="phone" size={16} /> +60 00-000 0000</span>
          <span className="fi"><Icon name="headset" size={16} /> Support: every day</span>
          <Link href="/contact" className="btn btn-gold footer-btn">Contact Us</Link>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© 2026 DataInvest. All rights reserved.</span>
        <span>Returns shown are projected and not guaranteed. Investing involves risk, including loss of money.</span>
      </div>
    </footer>
  );
}
