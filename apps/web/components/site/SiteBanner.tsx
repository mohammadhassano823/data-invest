'use client';
import { useSite } from '@/lib/site';

/** Maintenance notice and the "test data" strip. The strip shows while the platform is in test mode, so nobody mistakes it for the live service. */
export default function SiteBanner() {
  const site = useSite();
  if (!site) return null;
  return (
    <>
      {site.testMode ? <div className="strip strip-test">TEST MODE: this is not the live service. No real money is handled and all data is test data.</div> : null}
      {!site.realMoneyOpen && !site.testMode ? <div className="strip strip-info">Our service is not open for deposits and investments yet.</div> : null}
      {site.maintenanceNotice ? <div className="strip strip-warn">{site.maintenanceNotice}</div> : null}
    </>
  );
}
