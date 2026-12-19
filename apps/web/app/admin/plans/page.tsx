'use client';
import { useState } from 'react';
import DashboardShell from '@/components/DashboardShell';
import { Empty, Err, Note, Pill, Spinner } from '@/components/dash/ui';
import LossForm from '@/components/dash/LossForm';
import { post } from '@/lib/api';
import { adminNav } from '@/lib/nav';
import { useLoad } from '@/lib/useLoad';

type P = { id: string; code: string; status: string; name: string; currentVersion: number | null; hasDraft: boolean };

const blank = {
  name: '', description: '', amountFixed: true, minAmount: '100.00', maxAmount: '100.00', profitMethod: 'PERCENT_FULL_TERM', roiPercent: '80',
  durationValue: 28, durationUnit: 'DAYS', startRule: 'ON_APPROVAL', payoutTiming: 'AT_MATURITY', principalRule: 'WITH_LAST_PROFIT',
  totalCapacity: '100000.00', perInvestorLimit: '1000.00', planTerms: '', riskDisclosure: '',
};

export default function AdminPlans() {
  const l = useLoad<P[]>('/admin/plans');
  const [f, setF] = useState(blank);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lossPlan, setLossPlan] = useState<string | null>(null);
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((o) => ({ ...o, [k]: k === 'durationValue' ? Number(e.target.value) : k === 'amountFixed' ? e.target.value === 'yes' : e.target.value }));

  async function create(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null); setOk(null);
    try {
      const body = { ...f, isPublic: true, allowedCountries: ['MY'], maxAmount: f.amountFixed ? f.minAmount : f.maxAmount, roiPercent: f.profitMethod === 'FIXED_AMOUNT' ? undefined : f.roiPercent };
      await post('/admin/plans', body);
      setF(blank); setOk('Saved as a draft. Press Publish to show it to investors.'); await l.reload();
    } catch (x) { setError(x instanceof Error ? x.message : 'Could not save.'); } finally { setBusy(false); }
  }
  async function publish(id: string) {
    if (!confirm('Publish this plan? After this its amounts and terms are locked. To change them later you create a new version.')) return;
    setError(null);
    try { await post(`/admin/plans/${id}/publish`); await l.reload(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not publish.'); }
  }
  async function status(id: string, s: string) {
    setError(null);
    try { await post(`/admin/plans/${id}/status`, { status: s, reason: s === 'ACTIVE' ? undefined : 'Changed by admin' }); await l.reload(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not save.'); }
  }
  return (
    <DashboardShell title="Investment Plans" role="SUPER_ADMIN" nav={adminNav}>
      <Err>{error ?? l.error}</Err><Note>{ok}</Note>
      {l.busy && !l.data ? <Spinner /> : null}
      <div className="grid-2">
        <section className="panel">
          <h2>Plans</h2>
          {l.data?.length === 0 ? <Empty>No plans yet. Create the first one.</Empty> : null}
          {l.data?.map((p) => (
            <div key={p.id} style={{ borderTop: '1px solid var(--line)', padding: '12px 0', display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <div><b>{p.name}</b> <Pill text={p.currentVersion ? p.status : 'DRAFT'} /><div style={{ fontSize: 13, color: 'var(--muted)' }}>{p.code} · {p.currentVersion ? `version ${p.currentVersion}` : 'not published'}</div></div>
              <div style={{ display: 'flex', gap: 6 }}>
                {p.hasDraft ? <button className="btn btn-gold" onClick={() => publish(p.id)}>Publish</button> : null}
                {p.currentVersion && p.status === 'ACTIVE' ? <button className="btn" onClick={() => status(p.id, 'PAUSED')}>Pause</button> : null}
                {p.currentVersion ? <button className="btn" onClick={() => setLossPlan(lossPlan === p.id ? null : p.id)}>Record loss</button> : null}
                {p.currentVersion && p.status !== 'ACTIVE' ? <button className="btn" onClick={() => status(p.id, 'ACTIVE')}>Turn on</button> : null}
              </div>
            </div>
          ))}
          {lossPlan ? <div style={{ marginTop: 14 }}><LossForm target={{ kind: 'plan', id: lossPlan }} onDone={() => setLossPlan(null)} /></div> : null}
        </section>
        <section className="panel">
          <h2>Create a plan</h2>
          <form className="dform" onSubmit={create}>
            <label>Plan name<input value={f.name} onChange={set('name')} required /></label>
            <label>Short description<input value={f.description} onChange={set('description')} required /></label>
            <label>Amount type<select value={f.amountFixed ? 'yes' : 'no'} onChange={set('amountFixed')}><option value="yes">One fixed amount</option><option value="no">Investor chooses between a minimum and maximum</option></select></label>
            <label>{f.amountFixed ? 'Amount (RM)' : 'Smallest amount (RM)'}<input value={f.minAmount} onChange={set('minAmount')} required /></label>
            {!f.amountFixed ? <label>Largest amount (RM)<input value={f.maxAmount} onChange={set('maxAmount')} required /></label> : null}
            <label>How profit is worked out<select value={f.profitMethod} onChange={set('profitMethod')}><option value="PERCENT_FULL_TERM">Percent of the amount, for the whole period</option><option value="PERCENT_PER_PERIOD">Percent of the amount, every day / week / month</option></select></label>
            <label>Profit percent (for example 80)<input value={f.roiPercent} onChange={set('roiPercent')} required /></label>
            <label>How long<input type="number" min={1} value={f.durationValue} onChange={set('durationValue')} required /></label>
            <label>Unit<select value={f.durationUnit} onChange={set('durationUnit')}><option value="DAYS">Days</option><option value="MONTHS">Months</option></select></label>
            <label>When money is paid<select value={f.payoutTiming} onChange={set('payoutTiming')}><option value="AT_MATURITY">At the end</option><option value="DAILY">Every day</option><option value="WEEKLY">Every week</option><option value="MONTHLY">Every month</option></select></label>
            <label>When the plan starts<select value={f.startRule} onChange={set('startRule')}><option value="ON_APPROVAL">When we approve it</option><option value="ON_PAYMENT_VERIFICATION">When we verify the payment</option></select></label>
            <label>Total the plan can take (RM)<input value={f.totalCapacity} onChange={set('totalCapacity')} required /></label>
            <label>Most one investor can put in (RM)<input value={f.perInvestorLimit} onChange={set('perInvestorLimit')} required /></label>
            <label>Plan terms (what the investor accepts)<textarea rows={4} value={f.planTerms} onChange={set('planTerms')} required style={{ font: 'inherit', padding: 10, border: '1.5px solid var(--line)', borderRadius: 10 }} /></label>
            <label>Risk disclosure<textarea rows={3} value={f.riskDisclosure} onChange={set('riskDisclosure')} required style={{ font: 'inherit', padding: 10, border: '1.5px solid var(--line)', borderRadius: 10 }} /></label>
            <button className="btn btn-gold" disabled={busy}>{busy ? 'Please wait…' : 'Save as draft'}</button>
          </form>
        </section>
      </div>
    </DashboardShell>
  );
}
