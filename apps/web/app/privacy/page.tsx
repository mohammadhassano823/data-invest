import LegalPage from '@/components/LegalPage';
import { LEGAL } from '@/lib/legal-content';

export const metadata = { title: 'Privacy Policy – DataNexaPro', description: LEGAL['privacy'].metaDescription };
export default function Page() { return <LegalPage crumb="Privacy" type="privacy" />; }
