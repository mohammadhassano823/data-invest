import PageHero from '@/components/PageHero';
import SiteFooter from '@/components/SiteFooter';
import ContactForm from '@/components/ContactForm';
import { Icon } from '@/components/Icons';

export const metadata = { title: 'Contact – DataInvest' };

const items = [
  ['mail', 'Email', 'support@datainvest.example'],
  ['phone', 'Phone', '+60 00-000 0000'],
  ['headset', 'Support hours', 'Every day, 9am to 9pm (Malaysia time)'],
] as const;

export default function Contact() {
  return (
    <>
      <PageHero title="Contact Us" subtitle="Questions about your account or a plan? We are here to help." crumb="Contact" />
      <section className="section">
        <div className="two-col contact">
          <div>
            <h2 className="h2">Talk to us</h2>
            <p className="lead">Send a message and we will answer by email. For anything urgent about your money, please include your investment reference.</p>
            {items.map(([icon, label, value]) => (
              <div className="contact-row" key={label}>
                <span className="ico"><Icon name={icon} size={22} /></span>
                <div><small>{label}</small><b>{value}</b></div>
              </div>
            ))}
          </div>
          <ContactForm />
        </div>
      </section>
      <SiteFooter />
    </>
  );
}
