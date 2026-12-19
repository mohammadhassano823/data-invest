'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Err, Field, Note, Pill, Spinner } from '@/components/dash/ui';
import { ApiError, api, get, niceDate, post, rm, upload } from '@/lib/api';
import { adminNav } from '@/lib/nav';

type V = Record<string, any>;
const blank = {
  name: '', description: '', category: '', isPublic: true, imageKey: '', amountFixed: true, minAmount: '', maxAmount: '', amountStep: '', totalCapacity: '', perInvestorLimit: '',
  profitMethod: 'PERCENT_FULL_TERM', roiPercent: '', fixedProfit: '', profitPeriod: 'MONTHLY', durationValue: 28, durationUnit: 'DAYS', startRule: 'ON_APPROVAL', fixedStartDate: '',
  payoutTiming: 'AT_MATURITY', principalRule: 'WITH_LAST_PROFIT', opensAt: '', closesAt: '', allowedCountries: 'MY', planTerms: '', riskDisclosure: '',
};
type F = typeof blank;
const STEPS = ['Basic', 'Amount', 'Profit', 'Duration and payout', 'Availability', 'Terms', 'Review'];
type Sched = { amount: string; totalProfit: string; totalReturn: string; startDate: string; maturityDate: string; totalDays: number; schedule: { number: number; dueDate: string; profit: string; principal: string }[] };

function Editor() {
  const id = useSearchParams().get('id');
  const router = useRouter();
  const [f, setF] = useState<F>(blank); const [step, setStep] = useState(0); const [versions, setVersions] = useState<V[]>([]);
  const [planId, setPlanId] = useState<string | null>(id); const [err, setErr] = useState<{ field?: string; message: string } | null>(null); const [ok, setOk] = useState<string | null>(null);
  const [rev, setRev] = useState<{ minimum: Sched; maximum: Sched } | null>(null); const [busy, setBusy] = useState(false); const [locked, setLocked] = useState(false);
  const set = <K extends keyof F>(k: K, v: F[K]) => setF((o) => ({ ...o, [k]: v }));
  const e = (k: string) => (err?.field === k ? err.message : null);

  useEffect(() => {
    if (!id) return;
    get<V>(`/admin/plans/${id}`).then((p) => {
      setVersions(p.versions);
      const v = p.versions[0]; if (!v) return;
      setLocked(v.locked);
      setF({
        name: v.name, description: v.description, category: p.category ?? '', isPublic: p.isPublic, imageKey: v.imageKey ?? '', amountFixed: v.amountFixed, minAmount: v.minAmount, maxAmount: v.maxAmount, amountStep: v.amountStep ?? '',
        totalCapacity: v.totalCapacity, perInvestorLimit: v.perInvestorLimit, profitMethod: v.profitMethod, roiPercent: v.roiPercent ?? '', fixedProfit: v.fixedProfit ?? '', profitPeriod: v.profitPeriod ?? 'MONTHLY',
        durationValue: v.durationValue, durationUnit: v.durationUnit, startRule: v.startRule, fixedStartDate: v.fixedStartDate ?? '', payoutTiming: v.payoutTiming, principalRule: v.principalRule,
        opensAt: v.opensAt ? v.opensAt.slice(0, 16) : '', closesAt: v.closesAt ? v.closesAt.slice(0, 16) : '', allowedCountries: (v.allowedCountries ?? []).join(', '), planTerms: v.planTerms, riskDisclosure: v.riskDisclosure,
      });
    }).catch((x) => setErr({ message: x.message }));
  }, [id]);

  const body = () => ({
    name: f.name, description: f.description, category: f.category || undefined, isPublic: f.isPublic, imageKey: f.imageKey || undefined,
    amountFixed: f.amountFixed, minAmount: f.minAmount, maxAmount: f.amountFixed ? f.minAmount : f.maxAmount, amountStep: !f.amountFixed && f.amountStep ? f.amountStep : undefined,
    totalCapacity: f.totalCapacity, perInvestorLimit: f.perInvestorLimit, profitMethod: f.profitMethod,
    roiPercent: f.profitMethod !== 'FIXED_AMOUNT' ? f.roiPercent : undefined, fixedProfit: f.profitMethod === 'FIXED_AMOUNT' ? f.fixedProfit : undefined, profitPeriod: f.profitMethod === 'PERCENT_PER_PERIOD' ? f.profitPeriod : undefined,
    durationValue: Number(f.durationValue), durationUnit: f.durationUnit, startRule: f.startRule, fixedStartDate: f.startRule === 'FIXED_DATE' ? f.fixedStartDate : undefined,
    payoutTiming: f.payoutTiming, principalRule: f.principalRule, opensAt: f.opensAt ? new Date(f.opensAt).toISOString() : undefined, closesAt: f.closesAt ? new Date(f.closesAt).toISOString() : undefined,
    allowedCountries: f.allowedCountries.split(',').map((c) => c.trim()).filter(Boolean), planTerms: f.planTerms, riskDisclosure: f.riskDisclosure,
  });
  const fail = (x: unknown) => setErr(x instanceof ApiError ? { field: x.field, message: x.message } : { message: x instanceof Error ? x.message : 'Could not save.' });

  async function save(): Promise<string | null> {
    setErr(null); setOk(null); setBusy(true);
    try {
      if (planId) { await api('PATCH', `/admin/plans/${planId}/draft`, body()); setOk('Draft saved.'); return planId; }
      const p = await post<{ id: string }>('/admin/plans', body()); setPlanId(p.id); router.replace(`/admin/plans/edit?id=${p.id}`); setOk('Draft saved.'); return p.id;
    } catch (x) { fail(x); return null; } finally { setBusy(false); }
  }
  async function review() { setErr(null); try { setRev(await post('/admin/plans/schedule-preview', body())); } catch (x) { setRev(null); fail(x); } }
  useEffect(() => { if (step === 6) void review(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [step]);
  async function publish() {
    if (!confirm('Publish this version? It becomes locked. If you set a future opening time, the plan opens by itself at that time.')) return;
    const pid = await save(); if (!pid) return;
    try { await post(`/admin/plans/${pid}/publish`); router.push('/admin/plans'); } catch (x) { fail(x); }
  }
  async function newVersion() { try { await post(`/admin/plans/${planId}/new-version`); router.refresh(); location.reload(); } catch (x) { fail(x); } }

  const last = versions[0] as V | undefined;
  return (
    <>
      <div className="tabs">{STEPS.map((s, i) => <button key={s} className={`btn ${i === step ? 'btn-gold' : ''}`} onClick={() => setStep(i)}>{i + 1}. {s}</button>)}</div>
      <Err>{err && !err.field ? err.message : null}</Err><Note>{ok}</Note>
      {locked ? <div className="alert alert-warn">Version {last?.version} is published and locked. To change terms, create a new version. Running investments keep the old version.<div style={{ marginTop: 8 }}><button className="btn btn-gold" onClick={newVersion}>Create new version</button></div></div> : null}
      <section className="panel" style={{ maxWidth: 760 }}>
        <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0 }}>
          {step === 0 ? <>
            <Field label="Plan name" required error={e('name')}><input value={f.name} onChange={(x) => set('name', x.target.value)} /></Field>
            <Field label="Code"><input value={planId ? 'Assigned automatically' : 'Assigned when saved'} disabled /></Field>
            <Field label="Description" required error={e('description')}><textarea rows={3} value={f.description} onChange={(x) => set('description', x.target.value)} /></Field>
            <Field label="Category"><input value={f.category} onChange={(x) => set('category', x.target.value)} /></Field>
            <Field label="Image (JPG or PNG)"><input type="file" accept="image/png,image/jpeg" onChange={async (x) => { const file = x.target.files?.[0]; if (file) try { set('imageKey', (await upload<{ key: string }>('/admin/content/image', file)).key); } catch (y) { fail(y); } }} /></Field>
            {f.imageKey ? <small>Image attached.</small> : null}
            <Field label="Visibility"><select value={f.isPublic ? 'yes' : 'no'} onChange={(x) => set('isPublic', x.target.value === 'yes')}><option value="yes">Public</option><option value="no">Hidden</option></select></Field>
          </> : null}
          {step === 1 ? <>
            <Field label="Amount type" required><select value={f.amountFixed ? 'fixed' : 'range'} onChange={(x) => set('amountFixed', x.target.value === 'fixed')}><option value="fixed">One fixed amount</option><option value="range">Minimum and maximum</option></select></Field>
            <Field label={f.amountFixed ? 'Amount (RM)' : 'Minimum (RM)'} required error={e('minAmount')}><input value={f.minAmount} onChange={(x) => set('minAmount', x.target.value)} /></Field>
            {!f.amountFixed ? <><Field label="Maximum (RM)" required error={e('maxAmount')}><input value={f.maxAmount} onChange={(x) => set('maxAmount', x.target.value)} /></Field><Field label="Step (RM, optional)" error={e('amountStep')}><input value={f.amountStep} onChange={(x) => set('amountStep', x.target.value)} /></Field></> : null}
            <Field label="Total plan capacity (RM)" required error={e('totalCapacity')}><input value={f.totalCapacity} onChange={(x) => set('totalCapacity', x.target.value)} /></Field>
            <Field label="Limit per investor (RM)" required error={e('perInvestorLimit')}><input value={f.perInvestorLimit} onChange={(x) => set('perInvestorLimit', x.target.value)} /></Field>
          </> : null}
          {step === 2 ? <>
            <Field label="Profit method" required><select value={f.profitMethod} onChange={(x) => set('profitMethod', x.target.value)}><option value="PERCENT_FULL_TERM">Percentage for the full term</option><option value="PERCENT_PER_PERIOD">Percentage per period</option><option value="FIXED_AMOUNT">Fixed amount</option></select></Field>
            {f.profitMethod !== 'FIXED_AMOUNT' ? <Field label="ROI (%)" required error={e('roiPercent')}><input value={f.roiPercent} onChange={(x) => set('roiPercent', x.target.value)} /></Field> : <Field label="Fixed profit (RM)" required error={e('fixedProfit')}><input value={f.fixedProfit} onChange={(x) => set('fixedProfit', x.target.value)} /></Field>}
            {f.profitMethod === 'PERCENT_PER_PERIOD' ? <Field label="Profit period" required error={e('profitPeriod')}><select value={f.profitPeriod} onChange={(x) => set('profitPeriod', x.target.value)}><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option></select></Field> : null}
            <p style={{ color: 'var(--muted)', fontSize: 13 }}>Profit is always paid from real recorded profit. It is a projection and not guaranteed.</p>
          </> : null}
          {step === 3 ? <>
            <Field label="Duration" required error={e('durationValue')}><input type="number" min={1} value={f.durationValue} onChange={(x) => set('durationValue', Number(x.target.value))} /></Field>
            <Field label="Unit" required><select value={f.durationUnit} onChange={(x) => set('durationUnit', x.target.value)}><option value="DAYS">Days</option><option value="MONTHS">Months</option></select></Field>
            <Field label="Start rule" required><select value={f.startRule} onChange={(x) => set('startRule', x.target.value)}><option value="ON_APPROVAL">On approval</option><option value="ON_PAYMENT_VERIFICATION">On payment verification</option><option value="FIXED_DATE">On a fixed date</option></select></Field>
            {f.startRule === 'FIXED_DATE' ? <Field label="Fixed start date" required error={e('fixedStartDate')}><input type="date" value={f.fixedStartDate} onChange={(x) => set('fixedStartDate', x.target.value)} /></Field> : null}
            <Field label="Payout timing" required error={e('payoutTiming')}><select value={f.payoutTiming} onChange={(x) => set('payoutTiming', x.target.value)}><option value="AT_MATURITY">At maturity</option><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option></select></Field>
            <Field label="Principal" required><select value={f.principalRule} onChange={(x) => set('principalRule', x.target.value)}><option value="WITH_LAST_PROFIT">Paid with the last profit</option><option value="SEPARATE">Paid separately</option></select></Field>
          </> : null}
          {step === 4 ? <>
            <Field label="Opening date and time" error={e('opensAt')}><input type="datetime-local" value={f.opensAt} onChange={(x) => set('opensAt', x.target.value)} /></Field>
            <Field label="Closing date and time" error={e('closesAt')}><input type="datetime-local" value={f.closesAt} onChange={(x) => set('closesAt', x.target.value)} /></Field>
            <Field label="Allowed countries (codes, comma separated, for example MY, SG)" required><input value={f.allowedCountries} onChange={(x) => set('allowedCountries', x.target.value)} /></Field>
            <p style={{ color: 'var(--muted)', fontSize: 13 }}>A future opening time schedules the plan: it opens by itself at that time.</p>
          </> : null}
          {step === 5 ? <>
            <Field label="Plan terms" required error={e('planTerms')}><textarea rows={8} value={f.planTerms} onChange={(x) => set('planTerms', x.target.value)} /></Field>
            <Field label="Risk disclosure" required error={e('riskDisclosure')}><textarea rows={6} value={f.riskDisclosure} onChange={(x) => set('riskDisclosure', x.target.value)} /></Field>
          </> : null}
        </fieldset>
        {step === 6 ? (
          <>
            {!rev ? <Spinner /> : (['minimum', 'maximum'] as const).map((k) => (
              <div key={k} style={{ marginBottom: 18 }}>
                <h3>Schedule for the {k} amount: {rm(rev[k].amount)}</h3>
                <p>Projected profit {rm(rev[k].totalProfit)} · projected total {rm(rev[k].totalReturn)} · {niceDate(rev[k].startDate)} to {niceDate(rev[k].maturityDate)} ({rev[k].totalDays} days)</p>
                <div className="dtable-wrap"><table className="dtable"><thead><tr><th>#</th><th>Due</th><th>Profit</th><th>Principal</th></tr></thead><tbody>{rev[k].schedule.slice(0, 40).map((s) => <tr key={s.number}><td>{s.number}</td><td>{niceDate(s.dueDate)}</td><td>{rm(s.profit)}</td><td>{rm(s.principal)}</td></tr>)}</tbody></table></div>
              </div>
            ))}
            {versions.length > 1 && last ? <p style={{ color: 'var(--muted)' }}>Previous version {versions[1].version}: {versions[1].name}, {rm(versions[1].minAmount)}–{rm(versions[1].maxAmount)}, {versions[1].roiPercent ?? versions[1].fixedProfit}{versions[1].roiPercent ? '%' : ''}.</p> : null}
          </>
        ) : null}
        <div className="toolbar" style={{ marginTop: 14 }}>
          <button className="btn" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
          {step < 6 ? <button className="btn" onClick={() => setStep(step + 1)}>Next</button> : null}
          {!locked ? <button className="btn" onClick={save} disabled={busy || !f.name}>Save draft</button> : null}
          {!locked && step === 6 ? <button className="btn btn-gold" onClick={publish} disabled={busy}>{f.opensAt && new Date(f.opensAt) > new Date() ? 'Schedule' : 'Publish'}</button> : null}
        </div>
      </section>
      {versions.length > 0 ? (
        <section className="panel" style={{ marginTop: 16, maxWidth: 760 }}>
          <h2>Version history</h2>
          {versions.map((v) => <div key={v.versionId} style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}>Version {v.version} <Pill text={v.locked ? 'PUBLISHED' : 'DRAFT'} /> {v.publishedAt ? `published ${niceDate(v.publishedAt)}` : 'draft'} · {v.name}</div>)}
          <small style={{ color: 'var(--muted)' }}>Who changed what and when is in the Audit Log (plan records).</small>
        </section>
      ) : null}
      <p><Link href="/admin/plans">Back to plans</Link></p>
    </>
  );
}

export default function PlanEditor() {
  return <DashboardShell title="Plan Editor" role="SUPER_ADMIN" nav={adminNav}><Suspense fallback={<Spinner />}><Editor /></Suspense></DashboardShell>;
}
