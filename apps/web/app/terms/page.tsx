import LegalPage from '@/components/LegalPage';
export const metadata = { title: 'Terms & Conditions – DataInvest' };
export default function Terms() {
  return <LegalPage title="Terms & Conditions" crumb="Terms" sections={[
    ['Using the platform', 'You must be an adult and give true information. You are responsible for keeping your login safe.'],
    ['Plans and investments', 'Each plan shows its amount, profit, total and dates. A copy of the terms you accept is saved for your investment and cannot be changed.'],
    ['Returns', 'Returns are projections and are not guaranteed. They are paid only from real profit that has been recorded with proof.'],
    ['Deposits and withdrawals', 'Deposits are added after payment is confirmed. Withdrawals are reviewed and approved before they are paid.'],
    ['Closing an account', 'We may pause or close an account to follow the law or to protect other users.'],
  ]} />;
}
