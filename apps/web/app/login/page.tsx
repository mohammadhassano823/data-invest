import Link from 'next/link';
import { AppleLogo, GoogleG, Icon } from '@/components/Icons';
import { LogoMark } from '@/components/Logo';

export const metadata = { title: 'Login – DataInvest' };

export default function Login() {
  return (
    <main className="login-wrap">
      <div className="login-card">
        <div style={{ display: 'grid', placeItems: 'center' }}><LogoMark size={56} /></div>
        <div style={{ fontSize: 30, fontWeight: 800, marginTop: 6, letterSpacing: -0.5 }}>DataInvest</div>
        <h1>Welcome Back!</h1>
        <div className="sub">Sign in to your account</div>

        <label className="field"><Icon name="mail" size={18} /><input type="email" placeholder="Email Address" aria-label="Email address" /></label>
        <label className="field"><Icon name="lock" size={18} /><input type="password" placeholder="Password" aria-label="Password" /><Icon name="eye" size={18} /></label>

        <div className="row-between">
          <label><input type="checkbox" defaultChecked /> Remember Me</label>
          <Link href="/forgot-password">Forgot Password?</Link>
        </div>

        <Link href="/investor" className="btn btn-gold btn-block">Login</Link>
        <div className="divider">or continue with</div>
        <div className="social">
          <Link href="#" className="btn"><GoogleG /> Google</Link>
          <Link href="#" className="btn"><AppleLogo /> Apple</Link>
        </div>
        <div className="foot">Don&apos;t have an account? <Link href="/register">Sign Up</Link></div>
      </div>
    </main>
  );
}
