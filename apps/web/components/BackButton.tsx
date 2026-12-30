'use client';
import { useRouter } from 'next/navigation';

/** Goes back one page. If the page was opened directly, it goes to the home page instead. */
export default function BackButton({ className = 'back-btn', label = 'Back' }: { className?: string; label?: string }) {
  const router = useRouter();
  return (
    <button type="button" className={className} onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))} aria-label="Go back">
      <span aria-hidden="true">←</span> {label}
    </button>
  );
}
