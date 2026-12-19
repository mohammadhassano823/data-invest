'use client';
import { useEffect, useState } from 'react';
import Phone, { type Platform } from '@/components/mobile/Phone';
import { ConfirmScreen, DepositScreen, HomeScreen, InvestmentsScreen, LoginScreen, PlansScreen, ProfileScreen, Welcome } from '@/components/mobile/Screens';

export default function MobileShowcase() {
  const [p, setP] = useState<Platform>('ios');
  useEffect(() => { if (new URLSearchParams(window.location.search).get('os') === 'android') setP('android'); }, []);
  return (
    <section className="m-stage">
      <div className="m-toggle" role="tablist" aria-label="Platform">
        <button className={p === 'ios' ? 'on' : ''} onClick={() => setP('ios')}>iPhone (iOS)</button>
        <button className={p === 'android' ? 'on' : ''} onClick={() => setP('android')}>Android</button>
      </div>
      <div className="m-grid">
        <Phone platform={p} label="Welcome" dark><Welcome /></Phone>
        <Phone platform={p} label="Login"><LoginScreen /></Phone>
        <Phone platform={p} label="Home" tab={0}><HomeScreen /></Phone>
        <Phone platform={p} label="Plans" tab={1}><PlansScreen /></Phone>
        <Phone platform={p} label="Confirm investment" tab={1}><ConfirmScreen /></Phone>
        <Phone platform={p} label="My investments" tab={3}><InvestmentsScreen /></Phone>
        <Phone platform={p} label="Deposit" tab={2}><DepositScreen /></Phone>
        <Phone platform={p} label="Profile" tab={4}><ProfileScreen /></Phone>
      </div>
    </section>
  );
}
