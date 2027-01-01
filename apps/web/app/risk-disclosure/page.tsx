import LegalPage from '@/components/LegalPage';
import { LEGAL } from '@/lib/legal-content';

export const metadata = { title: 'Risk Disclosure – DataNexaPro', description: LEGAL['risk-disclosure'].metaDescription };
export default function Page() { return <LegalPage crumb="Risk Disclosure" type="risk-disclosure" />; }
