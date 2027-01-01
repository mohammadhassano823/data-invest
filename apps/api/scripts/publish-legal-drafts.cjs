/**
 * Publishes the website policy text (apps/web/lib/legal-content.ts) as a new version of Terms, Privacy and Risk Disclosure,
 * but only where the live version is still the "TEST ..." placeholder. Nothing is deleted: the old version stays in the history,
 * and everyone accepts the new version at their next money request. Safe to run again.
 * Usage (from apps/api):  node scripts/publish-legal-drafts.cjs
 */
require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');
const ts = require('typescript');

const src = fs.readFileSync(path.join(__dirname, '../../web/lib/legal-content.ts'), 'utf8');
const mod = { exports: {} };
new Function('module', 'exports', ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(mod, mod.exports);
const { LEGAL, COMPANY_EMAIL } = mod.exports;
const MAP = { TERMS: 'terms', PRIVACY: 'privacy', RISK_DISCLOSURE: 'risk-disclosure' };

const toText = (d) => {
  const out = [d.introHeading, ...d.intro];
  d.sections.forEach((s, i) => {
    out.push(`${i + 1}. ${s.h}`);
    (s.p ?? []).forEach((p) => out.push(p));
    if (s.list) out.push(s.list.map((l) => `\u2022 ${l}`).join('\n'));
    (s.after ?? []).forEach((p) => out.push(p));
  });
  out.push(`${d.sections.length + 1}. Contact`, `${d.contactLine ?? 'For questions about this page:'}\nEmail: ${COMPANY_EMAIL}`);
  return out.join('\n\n');
};

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  for (const [type, slug] of Object.entries(MAP)) {
    const live = (await c.query(`SELECT id, version, text FROM "LegalDocument" WHERE type = $1::"LegalDocType" AND status = 'PUBLISHED' ORDER BY version DESC LIMIT 1`, [type])).rows[0];
    if (live && !/^TEST /.test(live.text) && !/DataInvest/.test(live.text)) { console.log(type, 'v' + live.version, 'is already real text: left alone'); continue; }
    const max = (await c.query(`SELECT COALESCE(MAX(version),0) v FROM "LegalDocument" WHERE type = $1::"LegalDocType"`, [type])).rows[0].v;
    const d = LEGAL[slug];
    const id = require('node:crypto').randomUUID();
    await c.query(`INSERT INTO "LegalDocument" (id, type, version, title, text, status, "publishedAt") VALUES ($1, $2::"LegalDocType", $3, $4, $5, 'PUBLISHED', now())`, [id, type, max + 1, d.title, toText(d)]);
    await c.query(`INSERT INTO "AuditLog" (id, action, "recordType", "recordId", "newValue") VALUES (gen_random_uuid(), 'LEGAL_PUBLISHED', 'LegalDocument', $1, $2::jsonb)`, [id, JSON.stringify({ type, version: max + 1, by: 'publish-legal-drafts script' })]);
    console.log(type, 'published as v' + (max + 1));
  }
  await c.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
