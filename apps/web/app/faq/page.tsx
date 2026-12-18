import PageHero from '@/components/PageHero';
import SiteFooter from '@/components/SiteFooter';
import { faqs } from '@/lib/data';

export const metadata = { title: 'FAQ – DataInvest' };

export default function Faq() {
  return (
    <>
      <PageHero title="Frequently Asked Questions" subtitle="Quick answers to the things people ask most." crumb="FAQ" />
      <section className="section narrow">
        {faqs.map((g) => (
          <div key={g.group} className="faq-group">
            <h2 className="h3">{g.group}</h2>
            {g.items.map(([q, a]) => (
              <details key={q} className="faq-item">
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        ))}
      </section>
      <SiteFooter />
    </>
  );
}
