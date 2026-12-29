import LegalPage from '@/components/LegalPage';
import { LEGAL } from '@/lib/legal-content';

export const metadata = { title: 'Terms & Conditions – DataInvest', description: LEGAL['terms'].metaDescription };
export default function Page() { return <LegalPage crumb="Terms" type="terms" />; }
