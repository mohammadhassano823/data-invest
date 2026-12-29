// Developer helper for testing only: fills the running DEV server with clearly-labelled TEST data
// (agent, investors in every state, plan, payment method, deposits, investments, withdrawal, FAQ, announcement, enquiry).
// Usage: node scripts/dev-seed-test-data.cjs   (API must be running on :4000 with TEST_MODE=1 in apps/api/.env)
// All logins: <name>@datainvest.test  /  Test-Pass-12345.   Nothing here is real. Refuses to run unless TEST_MODE=1.
const fs = require('fs'), path = require('path');
const env = {};
for (const l of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) { const m = /^([A-Z0-9_]+)=(.*)$/.exec(l); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ''); }
if (env.TEST_MODE !== '1') { console.log('Refused: TEST_MODE is not 1.'); process.exit(1); }
const { Client } = require('pg');
const API = 'http://localhost:4000/api', PW = 'Test-Pass-12345', ADMIN_PW = process.env.ADMIN_PW || 'admin@i123';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082', 'hex');
let n = 0;
async function call(method, p, token, body, idem) {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = 'Bearer ' + token;
  if (idem) h['Idempotency-Key'] = 'seed-' + Date.now() + '-' + (n++);
  for (let t = 0; t < 4; t++) {
    const r = await fetch(API + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    if (r.status === 429) { await new Promise((s) => setTimeout(s, 15000)); continue; }
    const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch {}
    if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${txt.slice(0, 200)}`);
    return j;
  }
  throw new Error('rate limited: ' + p);
}
async function upload(p, token) {
  const f = new FormData(); f.append('file', new Blob([PNG], { type: 'image/png' }), 'x.png');
  const r = await fetch(API + p, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: f });
  const j = await r.json(); if (!r.ok) throw new Error('upload ' + p + ' ' + JSON.stringify(j)); return j.key;
}
const log = (...a) => console.log(...a);
(async () => {
  const db = new Client({ connectionString: env.DIRECT_URL || env.DATABASE_URL }); await db.connect();
  const A = (await call('POST', '/auth/login', null, { email: 'admin@datainvest.local', password: ADMIN_PW })).accessToken;
  const ok = async (label, fn) => { try { const r = await fn(); log('ok  ', label); return r; } catch (e) { log('FAIL', label, '-', e.message); return null; } };

  // legal documents (needed for sign-up)
  for (const [type, title] of [['TERMS', 'Terms and Conditions'], ['PRIVACY', 'Privacy Policy'], ['RISK_DISCLOSURE', 'Risk Disclosure']]) {
    const have = await db.query(`SELECT 1 FROM "LegalDocument" WHERE type=$1 AND status='PUBLISHED' LIMIT 1`, [type]);
    if (!have.rowCount) await ok('legal ' + type, async () => { const d = await call('POST', '/admin/legal', A, { type, title, text: `TEST ${title}. This is placeholder text for testing only and is not a legal document. Returns are not guaranteed.` }); await call('POST', `/admin/legal/${d.id}/publish`, A); });
  }
  // payment method
  let pm = (await call('GET', '/admin/payment-methods', A)).find((x) => /TEST/.test(x.name));
  if (!pm) pm = await ok('payment method', () => call('POST', '/admin/payment-methods', A, { name: 'TEST Bank Transfer', bankName: 'Test Bank Berhad', accountName: 'DataInvest Test Sdn Bhd', accountNumber: '1234567890', instructions: 'TEST: transfer to this account and use your reference.', minAmount: '50.00', maxAmount: '50000.00', displayOrder: 1, enabled: true }));
  if (pm && !pm.enabled) { await db.query(`UPDATE "PaymentMethod" SET enabled=true WHERE id=$1`, [pm.id]); }
  // plans
  const plans = await call('GET', '/admin/plans', A);
  const planBody = (name, over) => ({ name, description: 'TEST plan. Not a real offer.', isPublic: true, amountFixed: false, minAmount: '100.00', maxAmount: '5000.00', profitMethod: 'PERCENT_FULL_TERM', roiPercent: '10', durationValue: 28, durationUnit: 'DAYS', startRule: 'ON_APPROVAL', payoutTiming: 'AT_MATURITY', principalRule: 'WITH_LAST_PROFIT', totalCapacity: '100000.00', perInvestorLimit: '10000.00', allowedCountries: ['MY'], planTerms: 'TEST plan terms. For testing only.', riskDisclosure: 'TEST risk disclosure. Returns are not guaranteed and you may lose money.', ...over });
  for (const [name, over] of [['TEST Plan 28 days', {}], ['TEST Plan 60 days', { durationValue: 60, roiPercent: '20' }]]) {
    if (!plans.find((p) => p.name === name)) await ok('plan ' + name, async () => { const c = await call('POST', '/admin/plans', A, planBody(name, over)); await call('POST', `/admin/plans/${c.id}/publish`, A); });
  }
  const liveCard = (await call('GET', '/plans')).find((p) => p.name === 'TEST Plan 28 days');
  const live = liveCard ? await call('GET', '/plans/' + liveCard.id) : null;

  // agent
  const em = (s) => `${s}@datainvest.test`;
  async function mkUser(label, email, reg) {
    const ex = await db.query(`SELECT id FROM "User" WHERE email=$1`, [email]);
    if (!ex.rowCount) await ok('register ' + label, () => call('POST', reg.agent ? '/auth/agent/apply' : '/auth/register', null, reg.body));
    await db.query(`UPDATE "User" SET "emailVerifiedAt"=now(), "mustChangePassword"=false WHERE email=$1`, [email]);
    return (await call('POST', '/auth/login', null, { email, password: PW })).accessToken;
  }
  const base = (fullName, email, phone) => ({ fullName, email, phone, country: 'MY', password: PW, confirmPassword: PW, acceptTerms: true, acceptPrivacy: true, acceptRisk: true });
  await mkUser('agent', em('agent.test'), { agent: true, body: { fullName: 'TEST Agent Aman', email: em('agent.test'), phone: '+60120000001', country: 'MY', password: PW, confirmPassword: PW, acceptTerms: true, businessName: 'TEST Agency', experienceNote: 'Test agent.' } });
  const ag = (await call('GET', '/admin/agents', A)).find((x) => x.email === em('agent.test'));
  if (ag && ag.status === 'APPLIED') await ok('approve agent', () => call('POST', `/admin/agents/${ag.id}/approve`, A));
  const code = (await db.query(`SELECT "referralCode" c FROM "Agent" a JOIN "User" u ON u.id=a."userId" WHERE u.email=$1`, [em('agent.test')])).rows[0]?.c;
  log('agent referral code:', code);

  const people = [
    ['inv.rich', 'TEST Rina Rich', '+60130000001', 'approved+funded+investing'],
    ['inv.new', 'TEST Nadia New', '+60130000002', 'nothing'],
    ['inv.kyc', 'TEST Kamal Pending', '+60130000003', 'kyc submitted'],
    ['inv.rejected', 'TEST Rahim Rejected', '+60130000004', 'kyc rejected'],
    ['inv.agent', 'TEST Aisha Referred', '+60130000005', 'referred by agent, approved'],
  ];
  const tok = {};
  for (const [k, name, phone] of people) {
    const body = base(name, em(k), phone); if (code) body.referralCode = code; // registration needs an agent code
    tok[k] = await mkUser(k, em(k), { body });
  }
  const kycFor = async (k, legal) => { const t = tok[k]; const keys = [await upload('/investor/kyc/upload', t), await upload('/investor/kyc/upload', t), await upload('/investor/kyc/upload', t)];
    await call('POST', '/investor/kyc', t, { legalName: legal, idType: 'NRIC', idNumber: '900101-14-' + String(1000 + n++), dateOfBirth: '1990-01-01', address: '1 Jalan Test, 50000 Kuala Lumpur, Malaysia', documents: [{ type: 'ID_FRONT', key: keys[0] }, { type: 'ID_BACK', key: keys[1] }, { type: 'SELFIE', key: keys[2] }] }); };
  const st = async (k) => (await db.query(`SELECT i."kycStatus" s FROM "Investor" i JOIN "User" u ON u.id=i."userId" WHERE u.email=$1`, [em(k)])).rows[0].s;
  for (const [k, legal] of [['inv.rich', 'TEST Rina Rich'], ['inv.kyc', 'TEST Kamal Pending'], ['inv.rejected', 'TEST Rahim Rejected'], ['inv.agent', 'TEST Aisha Referred']]) {
    if ((await st(k)) === 'NOT_SUBMITTED') await ok('kyc submit ' + k, () => kycFor(k, legal));
  }
  const subs = await call('GET', '/admin/kyc', A);
  const find = (name) => subs.find((s) => (s.investorName ?? s.name ?? '').includes(name) || JSON.stringify(s).includes(name));
  for (const [name, act] of [['Rina Rich', 'approve'], ['Aisha Referred', 'approve'], ['Rahim Rejected', 'reject']]) {
    const s = find(name); if (s && ['SUBMITTED', 'UNDER_REVIEW'].includes(s.status)) await ok(`kyc ${act} ${name}`, () => call('POST', `/admin/kyc/${s.id}/${act}`, A, act === 'reject' ? { note: 'TEST: photo is not clear, please upload again.' } : {}));
  }
  // deposits
  async function deposit(k, amount, decide) {
    if (!pm) return;
    await ok(`deposit ${amount} ${k}`, async () => {
      const t = tok[k]; const d = await call('POST', '/investor/deposits', t, { methodId: pm.id, amount }, true);
      const key = await upload('/investor/receipts', t);
      await call('POST', `/investor/deposits/${d.id}/receipt`, t, { bankReference: 'TESTREF' + (n++), transferDate: new Date().toISOString().slice(0, 10), receiptKey: key }, true);
      if (decide === 'approve') await call('POST', `/admin/deposits/${d.id}/approve`, A);
      if (decide === 'reject') await call('POST', `/admin/deposits/${d.id}/reject`, A, { note: 'TEST: the amount on the receipt does not match.' });
    });
  }
  const bal = async (k) => Number((await call('GET', '/investor/wallet', tok[k])).available ?? 0);
  if ((await bal('inv.rich')) < 500) { await deposit('inv.rich', '3000.00', 'approve'); await deposit('inv.rich', '500.00', 'reject'); await deposit('inv.rich', '700.00', null); }
  if ((await bal('inv.agent')) < 500) await deposit('inv.agent', '1000.00', 'approve');
  // investments
  if (live) {
    const mine = (k) => call('GET', '/investor/investments', tok[k]);
    if (!(await mine('inv.rich')).length) {
      const a = await ok('invest rich 1', () => call('POST', '/investor/investments', tok['inv.rich'], { planId: live.id, planVersionId: live.versionId, amount: '1000.00', acceptTerms: true }, true));
      await ok('invest rich 2', () => call('POST', '/investor/investments', tok['inv.rich'], { planId: live.id, planVersionId: live.versionId, amount: '500.00', acceptTerms: true }, true));
      const list = await call('GET', '/admin/investments?status=UNDER_REVIEW', A);
      if (list[0]) await ok('approve investment', () => call('POST', `/admin/investments/${list[0].id}/approve`, A, {}));
    }
    if (!(await mine('inv.agent')).length) await ok('invest agent investor', () => call('POST', '/investor/investments', tok['inv.agent'], { planId: live.id, planVersionId: live.versionId, amount: '400.00', acceptTerms: true }, true));
  }
  // content & support
  const faqs = await call('GET', '/admin/content/faqs', A);
  if (!faqs.length) for (const [q, a, c] of [['How do I start?', 'Create an account, verify your identity, add money to your wallet, then choose a plan.', 'Getting started'], ['Are returns guaranteed?', 'No. Returns are not guaranteed and you may lose money.', 'Risk'], ['How do I withdraw?', 'Add a verified bank account in your own name, then request a withdrawal.', 'Withdrawals']]) await ok('faq', () => call('POST', '/admin/content/faqs', A, { category: c, question: q, answer: a, position: 0, visible: true }));
  await ok('announcement', () => call('POST', '/admin/announcements', A, { title: 'TEST announcement', message: 'This is a test announcement for all investors.', audience: 'ALL', sendEmail: false, sendPush: false }));
  await ok('enquiry', () => call('POST', '/public/contact', null, { name: 'TEST Visitor', email: em('visitor'), phone: '+60125550000', message: 'Hello, this is a test enquiry from the contact form.', openedAt: Date.now() - 5000 }));
  await ok('support ticket', () => call('POST', '/support/tickets', tok['inv.rich'], { subject: 'TEST question about my deposit', message: 'Hello, when will my pending deposit be checked?', category: 'SUPPORT' }));
  await ok('complaint', () => call('POST', '/support/tickets', tok['inv.rich'], { subject: 'TEST complaint', message: 'This is a test complaint to check the complaint flow.', category: 'COMPLAINT' }));
  log('\nDONE. Logins: <name>@datainvest.test / ' + PW + '  names: agent.test inv.rich inv.new inv.kyc inv.rejected inv.agent');
  await db.end();
})().catch((e) => { console.log('FAILED:', e.message); process.exit(1); });
