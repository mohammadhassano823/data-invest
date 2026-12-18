import Link from 'next/link';
import { Icon } from '@/components/Icons';
import { LogoMark } from '@/components/Logo';

export const metadata = { title: 'Reset password – DataInvest' };

export default function Forgot() {
  return (
    <main className="login-wrap">
      <div className="login-card">
        <div style={{ display: 'grid', placeItems: 'center' }}><LogoMark size={52} /></div>
        <h1>Forgot your password?</h1>
        <div className="sub">Enter your email and we will send you a link to set a new one.</div>
        <label className="field"><Icon name="mail" size={18} /><input type="email" placeholder="Email Address" aria-label="Email address" /></label>
        <Link href="/login" className="btn btn-gold btn-block">Send reset link</Link>
        <div className="foot"><Link href="/login">Back to login</Link></div>
      </div>
    </main>
  );
}
