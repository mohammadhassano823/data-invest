import LegalPage from '@/components/LegalPage';
export const metadata = { title: 'Privacy Policy – DataInvest' };
export default function Privacy() {
  return <LegalPage title="Privacy Policy" crumb="Privacy" sections={[
    ['What we collect', 'Your name, contact details, identity documents, bank details and your activity on the platform.'],
    ['Why we collect it', 'To run your account, verify your identity, pay you, prevent fraud and follow the law.'],
    ['Who can see it', 'Only you and authorised staff who need it. Staff access is recorded.'],
    ['How long we keep it', 'As long as needed to run your account and meet legal record-keeping rules.'],
    ['Your rights', 'You can ask to see, correct or delete your information, as allowed by law.'],
  ]} />;
}
