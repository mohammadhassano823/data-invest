import MobileShowcase from '@/components/mobile/MobileShowcase';
import SiteFooter from '@/components/SiteFooter';
import PageHero from '@/components/PageHero';

export const metadata = { title: 'Mobile App – DataInvest' };

export default function Mobile() {
  return (
    <>
      <PageHero title="Mobile App" subtitle="DataInvest on iPhone and Android. Same account, same numbers." crumb="Mobile App" />
      <MobileShowcase />
      <SiteFooter />
    </>
  );
}
