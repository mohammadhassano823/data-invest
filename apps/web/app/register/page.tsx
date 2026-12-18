import Link from 'next/link';
import { AppleLogo, GoogleG, Icon } from '@/components/Icons';
import { LogoMark } from '@/components/Logo';

export const metadata = { title: 'Create account – DataInvest' };

export default function Register() {
  return (
    <main className="login-wrap">
      <div className="login-card">
        <div style={{ display: 'grid', placeItems: 'center' }}><LogoMark size={52} /></div>
        <div style={{ fontSize: 28, fontWeight: 800, marginTop: 6, letterSpacing: -0.5 }}>DataInvest</div>
        <h1>Create your account</h1>
        <div className="sub">It takes less than two minutes</div>

        <label className="field"><Icon name="user" size={18} /><input placeholder="Full name" aria-label="Full name" /></label>
        <label className="field"><Icon name="mail" size={18} /><input type="email" placeholder="Email Address" aria-label="Email address" /></label>
        <label className="field"><Icon name="phone" size={18} /><input type="tel" placeholder="Phone number" aria-label="Phone number" /></label>
        <label className="field"><Icon name="lock" size={18} /><input type="password" placeholder="Password" aria-label="Password" /><Icon name="eye" size={18} /></label>
        <label className="field"><Icon name="share" size={18} /><input placeholder="Referral code (optional)" aria-label="Referral code" /></label>

        <div className="row-between" style={{ justifyContent: 'flex-start' }}>
          <label style={{ textAlign: 'left' }}><input type="checkbox" /> I agree to the <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link></label>
        </div>

        <Link href="/investor" className="btn btn-gold btn-block">Create Account</Link>
        <div className="divider">or continue with</div>
        <div className="social">
          <Link href="#" className="btn"><GoogleG /> Google</Link>
          <Link href="#" className="btn"><AppleLogo /> Apple</Link>
        </div>
        <div className="foot">Already have an account? <Link href="/login">Login</Link></div>
      </div>
    </main>
  );
}
