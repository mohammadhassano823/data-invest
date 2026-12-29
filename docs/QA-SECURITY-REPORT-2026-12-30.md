# DataInvest QA, security and production-readiness report (30 Dec 2026)

Source of requirements: only the instructions given directly in our discussions. The requirements PDF was not used.
Statuses: PASS (tested), FAIL (issue found), FIXED (corrected and retested), BLOCKED (missing access), NOT TESTED.
Branch: `adil-dev`. Recovery tag before this work: `recovery-2026-12-29`.

## 1. Backend (NestJS, Prisma, PostgreSQL)

| Check | Result |
|---|---|
| Full backend suite, clean run (nothing edited during it) | **PASS: 20 files, 154/154 tests** (40 min on Neon). |
| TypeScript typecheck (api, web, mobile) | PASS |
| Earlier 1 failed test ("wallet too small", HTTP 500) | The log showed `Server has closed the connection` inside an unrelated read. Cause: the database host closes idle connections. **FIXED**: pool now keeps connections alive and drops idle ones after 20 s. The clean full run above had no such failure. Not proven gone for ever. |
| Regression run after the last edits (portfolio, content, commission files) | see section 9 |
| Lint | The project's "lint" is only `tsc --noEmit`. No ESLint is configured. NOT TESTED beyond typecheck. |
| Concurrency / race tests | The existing suite has idempotency-key and duplicate tests (deposits, investments, withdrawals, commissions: unique database rules). No separate load or parallel-request test was written. NOT TESTED under load. |

## 2. Financial integrity (all backend tests)

- Ledger is double-entry and append-only (database rules, 9 tests). Wallet balance equals ledger lines (ledger tests 7, books check in support tests).
- Duplicate protection: idempotency keys on money posts; unique `(investment, commission type)`; recovery unique per commission. PASS.
- Accepted plan terms stay unchanged (plan version locking; a published version cannot be edited). PASS.
- Daily plan: 12:00 noon Malaysia time = 04:00 UTC, copy tool and opening/closing job tested. PASS. The admin plan editor's own date boxes were not checked for time zone. NOT TESTED.
- Direct and referral commission: independent, one level, percent or fixed, minimum investment, per plan, highest percentage set by Super Admin. PASS.
- Reversal: pending and approved commissions reverse (with ledger entries). **Paid** commission becomes a visible recovery (agent, investment, amount, status, audit, notification, "money received" with proof, "do not recover" with reason). PASS (tests and browser).
- Returns follow the existing implemented rule (paid from recorded real profit). Kept as built.

## 3. Security audit

| Area | Finding |
|---|---|
| Dependencies (web + api, `pnpm audit --prod`) | PASS: no known vulnerabilities. |
| Dependencies (mobile, `npm audit --omit=dev`) | 8 findings (5 moderate, 3 high) in build-tool packages (`node-forge`, `domutils`, `css-what`, `minimatch` through expo and svg tooling). They are not server code. `npm audit fix --force` is a breaking change, so it was NOT applied. Review at the next Expo upgrade. |
| Helmet, no-store caching, CORS limited to listed origins, no `X-Powered-By` | PASS (code review). |
| Cookies | httpOnly, `SameSite=Strict`, `Secure` in production; website never sees tokens. PASS (code review + tests). |
| Rate limits | Strict limits on all login, OTP, registration, reset routes; contact form 5 per minute. PASS (code review). |
| File uploads | 10 MB limit, real file type checked by content (magic bytes), scan test. PASS (tests). |
| IDOR / roles | Access tests (9) and agent privacy tests pass; the recruiting agent cannot see the recruited agent's customer name. PASS. |
| Production guards | The API refuses to start in production with TEST_MODE, THROTTLE_OFF, http origins, placeholder secrets, missing email server. PASS (code review). |
| Audit log | Append-only; commission, rule, recruiter, recovery, setting changes are logged. PASS. |
| Contact form robots | **FIXED**: before, the "time opened" value came from the browser, so a robot could fake it. Now the server issues a signed token; a form sent in under 3 seconds, with no token, a fake token, or the hidden field filled is refused or ignored; the same message twice in 10 minutes is ignored; the message is emailed to the company. Tests + browser. |
| Mobile release safety | **FIXED**: a store build refuses to run if the server address is not `https`. Added `eas.json` with staging and production profiles (placeholders for the real domains). |
| Not done | Penetration testing, XSS/CSRF fuzzing, SQL injection fuzzing, backup restore drill, database role permissions review. NOT TESTED. |

## 4. Issues found and fixed in this round

1. Registration did not require an agent code → now required (setting), web + mobile + tests.
2. Commission "25% fixed limit" → now a Super Admin setting.
3. Paid commission was silently left when its investment was reversed → recovery workflow.
4. Cooling-off cancel reversed only pending commissions → now both types, with ledger entries for approved ones.
5. How It Works / About layout broken (a CSS name used twice).
6. Legal pages: TEST placeholder text would have been shown on `/terms`, `/privacy`, `/risk-disclosure`. Pages now carry the full policy text, and a script published it as version 2 on the dev database (old versions kept; users accept the new version at their next money request).
7. PDF statement: summary boxes were misplaced, a section heading drifted, and the footer would have created an empty page. Fixed, and restyled in the website's navy and gold. Sample checked as an image.
8. Daily report added (admin Reports & Exports, date filter, CSV/Excel).
9. Share module hidden: old pages redirect; no data or backend deleted.
10. Contact message now always reaches the company inbox (before, it was only sent if an admin setting was filled in).
11. Database connection drops (see section 1).

## 5. Browser tests (real Chrome, test database, test mode, no real email)

PASS: header and footer items, dashboard links, all public routes (12), logged-out dashboard redirect to login, the four legal pages (text, table of contents, refresh, titles), no sideways scrolling at 390 px and 768 px on 8 pages each, phone menu, old share pages redirect, contact form (robot-speed refused, person accepted, token-less robot refused, hidden field ignored), daily report (shown, one-day filter, CSV), agent invitation link, registration form asks for the agent code. Earlier in this session: commission rules, filters, search, statement, CSV, approve, recovery, agent screens.
Not a bug: the daily report table shows 20 rows per page (31 days are covered by the pager).
NOT TESTED in a browser: the other admin screens, investor screens (deposit, KYC upload, withdrawal), forms with the real Gmail.

## 6. Android and iOS

- Android bundle build (`expo export`): PASS. iOS bundle build: PASS. TypeScript: PASS.
- Release builds (signed AAB/IPA): **BLOCKED**: need an Expo (EAS) account, Apple developer account and signing credentials.
- On-device tests (startup, login, OTP, wallet, deposits, KYC uploads, push, back button, keyboard, offline): **NOT TESTED** (no phone or emulator used).
- Mobile has no agent or admin screens (agents and admin use the website). The mobile register screen has the agent-code field (not run on a device).

## 7. Production deployment readiness

Ready in code: production guards, health endpoint, eas.json, launch checklist in `docs/LAUNCH-CHECKLIST.md`.
**Blockers / needs you:**
- Real hosting, domain, https, `WEB_ORIGINS` (https only), `API_URL`.
- File storage (S3) keys; production database with backups; run `prisma migrate deploy` (2 new migrations: `20261229230000_commission_types`, `20261229240000_commission_recovery`; both only add columns and tables; **not run on any production database**).
- Gmail app password is set in `apps/api/.env` on this laptop only. For production use a proper mail provider or keep Gmail with its sending limits in mind.
- Reset the Neon password shown in chat earlier, replace the default admin password, back up `FIELD_ENCRYPTION_KEY`, `HMAC_KEY`, `JWT_ACCESS_SECRET`.
- `TEST_MODE` is now `0` in `.env`. Real-money mode stays OFF until the legal documents and company registration are confirmed.
- The policy pages are initial drafts from the client's text. A qualified legal adviser should review them before real money.
- Apple and Google accounts, real logo, EAS project id.

## 8. Database migration summary

- `20261229230000_commission_types`: new enum and columns (agent recruiter, commission type, rule fixed amount and minimum); existing commissions become DIRECT; unique key changed from investment to (investment, type). Applied to the dev database and the test schema only.
- `20261229240000_commission_recovery`: new table `CommissionRecovery`. Applied to the test schema only. **Not yet applied to the dev database** (it will be applied by `prisma migrate deploy` before the next dev run of recovery).
- Data script `apps/api/scripts/publish-legal-drafts.cjs`: added version 2 of Terms, Privacy and Risk Disclosure on the dev database. Nothing deleted.
- Test-schema mistake corrected: I disabled and re-enabled a trigger on `LegalDocument` in the test schema only.

## 9. Final regression run

See the end of this file for the latest result.

## Final regression

Full backend suite (clean run): 20 files, 154/154 passed. After the last edits (PDF layout, legal page rendering, mobile guard): portfolio and commission files passed, content file 11/11 passed when run alone (the first run was cut off by my own time limit, not a test failure).
