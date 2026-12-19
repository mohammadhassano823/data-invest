'use client';
import { useEffect, useState, type ReactNode } from 'react';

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

/** Every list shows 20 rows per page (PDF section 8). */
export function usePaged<T>(rows: T[] | null | undefined, size = 20) {
  const [page, setPage] = useState(1);
  const total = rows?.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / size));
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);
  return { page, setPage, pages, total, slice: (rows ?? []).slice((page - 1) * size, page * size) };
}
export function Pager({ page, pages, total, setPage }: { page: number; pages: number; total: number; setPage: (n: number) => void }) {
  if (total <= 20) return null;
  return (
    <div className="pager">
      <span>{total} rows · page {page} of {pages}</span>
      <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
      <button className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
    </div>
  );
}

/** A labelled field with its error shown beside it. */
export function Field({ label, error, required, children }: { label: string; error?: string | null; required?: boolean; children: ReactNode }) {
  return <label className="dfield"><span className={required ? 'req' : ''}>{label}</span>{children}{error ? <div className="err">{error}</div> : null}</label>;
}

/** Status names and colours are the same on every panel. */
export function Alerts({ items }: { items: { level: 'warn' | 'bad' | 'info'; text: string; link?: string }[] }) {
  return <>{items.map((a, i) => <div key={i} className={`alert alert-${a.level}`}>{a.link ? <a href={a.link}>{a.text}</a> : a.text}</div>)}</>;
}
