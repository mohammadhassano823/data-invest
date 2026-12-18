import PageHero from '@/components/PageHero';
import SiteFooter from '@/components/SiteFooter';

export default function LegalPage({ title, crumb, sections }: { title: string; crumb: string; sections: [string, string][] }) {
  return (
    <>
      <PageHero title={title} subtitle="Please read this carefully." crumb={crumb} />
      <section className="section narrow legal">
        <div className="notice"><b>Draft.</b> This text is a placeholder and will be replaced by the final version after legal review.</div>
        {sections.map(([h, p], i) => (
          <div key={h}>
            <h2 className="h3">{i + 1}. {h}</h2>
            <p>{p}</p>
          </div>
        ))}
      </section>
      <SiteFooter />
    </>
  );
}
