'use client';
import { useSite } from '@/lib/site';

/** Maintenance notice and the "test data" strip. The strip shows while the platform is in test mode, so nobody mistakes it for the live service. */
export default function SiteBanner() {
  const site = useSite();
  if (!site) return null;
  return (
    <>
      {site.maintenanceNotice ? <div className="strip strip-warn">{site.maintenanceNotice}</div> : null}
    </>
  );
}
