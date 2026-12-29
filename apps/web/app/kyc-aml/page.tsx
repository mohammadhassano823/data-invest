import LegalPage from '@/components/LegalPage';
import { LEGAL } from '@/lib/legal-content';

export const metadata = { title: 'KYC & AML Policy – DataInvest', description: LEGAL['kyc-aml'].metaDescription };
export default function KycAml() { return <LegalPage crumb="KYC/AML Policy" type="kyc-aml" />; }
