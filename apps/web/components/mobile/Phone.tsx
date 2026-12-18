import type { ReactNode } from 'react';
import { Icon } from '@/components/Icons';

export type Platform = 'ios' | 'android';

export default function Phone({ platform, label, dark, tab, children }: { platform: Platform; label: string; dark?: boolean; tab?: number; children: ReactNode }) {
  const tabs = [['home', 'Home'], ['plans', 'Plans'], ['wallet', 'Wallet'], ['history', 'Activity'], ['user', 'Profile']] as const;
  return (
    <figure className="m-fig">
      <div className={`m-phone ${platform}`}>
        <div className={`m-screen ${dark ? 'dark' : ''}`}>
          <div className="m-status">
            <span>9:41</span>
            {platform === 'ios' ? <i className="island" /> : <i className="punch" />}
            <span className="m-sys">{platform === 'ios' ? '5G  ▮▮▮' : '▾ ▮▮'}</span>
          </div>
          <div className="m-body">{children}</div>
          {tab !== undefined && (
            <nav className="m-tabs">
              {tabs.map(([k, t], i) => (
                <span key={k} className={i === tab ? 'on' : ''}>
                  <Icon name={k} size={18} />{t}
                </span>
              ))}
            </nav>
          )}
          {platform === 'ios' ? <div className="m-homebar" /> : <div className="m-androidnav"><span>◁</span><span>○</span><span>□</span></div>}
        </div>
      </div>
      <figcaption>{label}</figcaption>
    </figure>
  );
}
