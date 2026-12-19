'use client';
import PageHero from '@/components/PageHero';
import SiteFooter from '@/components/SiteFooter';
import ContactForm from '@/components/ContactForm';
import { Icon } from '@/components/Icons';
import { useSite } from '@/lib/site';

export default function Contact() {
  const c = useSite()?.company;
  const items = [
    ['plans', 'Address', c?.address], ['mail', 'Email', c?.email], ['phone', 'Phone', c?.phone], ['headset', 'Office hours', c?.officeHours],
  ].filter((i) => i[2]) as [string, string, string][];
  return (
    <>
      <PageHero title="Contact Us" subtitle="Questions about your account or a plan? We are here to help." crumb="Contact" />
      <section className="section">
        <div className="two-col contact">
          <div>
            <h2 className="h2">Talk to us</h2>
            <p className="lead">Send a message and we will answer by email. For anything urgent about your money, please include your investment reference.</p>
            {items.length === 0 ? <p style={{ color: 'var(--muted)' }}>Our contact details will appear here soon.</p> : null}
            {items.map(([icon, label, value]) => (
              <div className="contact-row" key={label}>
                <span className="ico"><Icon name={icon} size={22} /></span>
                <div><small>{label}</small><b>{value}</b></div>
              </div>
            ))}
            {c?.mapLink ? <p><a className="btn" href={c.mapLink} target="_blank" rel="noopener noreferrer">Open map</a></p> : null}
          </div>
          <ContactForm />
        </div>
      </section>
      <SiteFooter />
    </>
  );
}
