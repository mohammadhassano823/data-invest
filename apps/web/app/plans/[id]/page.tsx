'use client';
import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import PageHero from '@/components/PageHero';
import SiteFooter from '@/components/SiteFooter';
import { SeeRealPlans } from '@/components/ExamplePlans';
import { hasSession } from '@/lib/api';

/** Real plan details are only for logged-in people, inside their dashboard. Everyone else is asked to log in or create an account. */
export default function PlanDetailGate() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  useEffect(() => { if (hasSession()) router.replace(`/investor/plans/${id}`); }, [id, router]);
  return (
    <>
      <PageHero title="Investment Plan" subtitle="The real plans are inside your dashboard." crumb="Investment Plans" />
      <section className="section"><SeeRealPlans /></section>
      <SiteFooter />
    </>
  );
}
