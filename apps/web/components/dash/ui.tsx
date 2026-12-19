'use client';
import type { ReactNode } from 'react';

export const Err = ({ children }: { children?: string | null }) => (children ? <div className="form-error" role="alert">{children}</div> : null);
export const Note = ({ children }: { children?: ReactNode }) => (children ? <div className="form-note">{children}</div> : null);
export const Empty = ({ children }: { children: ReactNode }) => <div className="dash-empty">{children}</div>;
export const Spinner = () => <div className="dash-loading">Loading…</div>;

const DONE = ['ACTIVE', 'COMPLETED', 'APPROVED', 'PAID', 'VERIFIED', 'IN'];
const BAD = ['REJECTED', 'CANCELLED', 'FAILED', 'OUT'];
export function Pill({ text }: { text: string }) {
  const cls = DONE.includes(text) ? 'pill-green' : BAD.includes(text) ? 'pill-red' : 'pill-gold';
  return <span className={`pill ${cls}`}>{text.replace(/_/g, ' ')}</span>;
}

export function KycBanner({ status }: { status?: string }) {
  if (!status || status === 'APPROVED') return null;
  const text: Record<string, string> = {
    NOT_SUBMITTED: 'Please complete identity verification before you deposit or invest.',
    SUBMITTED: 'Your documents are being checked. We will email you when it is done.',
    UNDER_REVIEW: 'Your documents are being checked. We will email you when it is done.',
    REJECTED: 'Your verification was not approved. Please open Verification to see why and send again.',
    RESUBMISSION_REQUIRED: 'We need you to send your documents again. Open Verification to see why.',
  };
  return <div className="form-note" style={{ background: '#fff3d6', color: '#7a4b00', marginBottom: 16 }}>{text[status] ?? 'Identity verification is needed.'}</div>;
}
