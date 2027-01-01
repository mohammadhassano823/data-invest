import LegalPage from '@/components/LegalPage';
import { LEGAL } from '@/lib/legal-content';

export const metadata = { title: 'Terms & Conditions – DataNexaPro', description: LEGAL['terms'].metaDescription };
export default function Page() { return <LegalPage crumb="Terms" type="terms" />; }
