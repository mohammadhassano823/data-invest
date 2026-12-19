'use client';
import { useEffect, useState } from 'react';

export interface Site {
  company: { name: string; address: string; phone: string; email: string; officeHours: string; mapLink: string; registrationNumber: string; licenceDetails: string; mission: string };
  business: { activity: string; type: string; website: string; location: string; useOfFunds: string; howProfitIsMade: string; risks: string; filledIn: boolean };
  logoUrl: string | null; maintenanceNotice: string | null; banners: { id: string; title: string; link: string | null; imageUrl: string | null }[];
  realMoneyOpen: boolean; testMode: boolean; sharesEnabled: boolean;
}
let cache: Site | null = null;
let pending: Promise<Site | null> | null = null;
function load() {
  pending ??= fetch('/api/public/site').then((r) => (r.ok ? r.json() : null)).then((s) => { cache = s; return s; }).catch(() => null);
  return pending;
}
/** Company details and notices from the admin Settings, shared by every public page. */
export function useSite() {
  const [site, setSite] = useState<Site | null>(cache);
  useEffect(() => { let on = true; if (!cache) void load().then((s) => { if (on) setSite(s); }); return () => { on = false; }; }, []);
  return site;
}
