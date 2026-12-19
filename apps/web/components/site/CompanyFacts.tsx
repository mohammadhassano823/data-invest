'use client';
import { useSite } from '@/lib/site';

/** Mission, registration number and licence details exactly as the client supplied them in Settings. Shows nothing that was not entered. */
export default function CompanyFacts() {
  const c = useSite()?.company;
  if (!c || (!c.mission && !c.registrationNumber && !c.licenceDetails)) return null;
  return (
    <section className="section narrow">
      {c.mission ? <><h2 className="h3">Our mission</h2><p className="lead">{c.mission}</p></> : null}
      {c.registrationNumber ? <p><b>Registration number:</b> {c.registrationNumber}</p> : null}
      {c.licenceDetails ? <p><b>Licence details:</b> {c.licenceDetails}</p> : null}
    </section>
  );
}
