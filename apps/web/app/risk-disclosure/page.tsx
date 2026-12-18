import LegalPage from '@/components/LegalPage';
export const metadata = { title: 'Risk Disclosure – DataInvest' };
export default function Risk() {
  return <LegalPage title="Risk Disclosure" crumb="Risk Disclosure" sections={[
    ['You can lose money', 'Investing involves risk. You may receive less than you invested, or nothing.'],
    ['Returns are not guaranteed', 'Figures shown are projections. Actual returns depend on real profit.'],
    ['Only invest what you can afford', 'Do not invest money you may need soon.'],
    ['Get advice', 'If you are unsure, speak to a qualified adviser before you invest.'],
  ]} />;
}
