# DataInvest: full project audit (29 Dec 2026)

Source: only the instructions and clarifications given directly in our discussions. The requirements PDF was not used.
Status words: **Working** (checked by a test or in a browser this session), **Built, not verified** (code exists, I did not run it), **Incomplete**, **Missing**, **Broken**, **Unneeded**.
Nothing here was tested on a phone or tablet.

## 1. Recommended website navigation

Header: Home · About · Investment Plans · How It Works · FAQ · Contact · Dashboards ▾ (Investor, Agent, Super Admin) · Login · Sign Up.

Done today: "Shareholders" removed from the header and the footer. "Mobile App" removed from the header menu, the phone menu and the footer, because there is no real download yet (the `/mobile` page is only a design preview). Add it back when an app-store or download link exists.

Not verified: that each Dashboards link lands on the right login when logged out; the phone menu in a browser.
Missing: **KYC/AML Policy** page. The footer has Terms, Privacy and Risk Disclosure only. A KYC/AML page needs a new legal document type in the admin Legal screen, and the policy text must come from the client.
About page: it has no "the company is invested in other share companies" text. Add it only when the client gives the wording.

## 2. Feature status

| Area | Status | Evidence / gap |
|---|---|---|
| Public website (home, about, plans, how it works, FAQ, contact, legal) | Built, not verified | "How it works" and "About" layout bug found and fixed (a CSS name clash); checked in a desktop and a phone-size browser. Other public pages not re-checked. |
| Admin content (CMS, announcements, legal text) | Built, not verified | Backend content tests pass (11). Admin screens not opened by me this session. |
| Registration with agent code + email OTP | Working (backend) | Tests: missing, wrong, unapproved and valid code; code accepted in any letter case. Web and mobile forms changed; **web form not opened in a browser this session; mobile not run**. |
| Agent invitation | Incomplete | Investor link `/register?ref=CODE` works. There is **no invitation link for recruiting an agent**: the recruiter code must be typed on the agent form; `/agent-apply?ref=` is not read. |
| Investment plans and daily plans | Working (backend) | "Copy for next day" gives a draft that opens 12:00 noon Malaysia time and closes 12:00 noon the next day (test). The opening and closing job is tested. **Admin date and time boxes: Malaysia-time handling not verified.** Old accepted terms are stored per investment (tests in plans and investments). |
| Investor wallet, deposits, withdrawals | Working (backend) | 17 tests (deposits, withdrawals, ledger). Money is manual, no payment gateway. Not browser-tested this session. |
| Investment application and approval | Working (backend) | 11 tests. Cooling-off cancel now also reverses both commissions. |
| Returns and payments | Working (backend) | 7 tests. Rule in the code: returns are paid from recorded real profit with proof. Kept as built. |
| Direct commission | Working | Browser + 10 tests. |
| Agent-to-agent referral commission, one level | Working | Browser + tests (A recruits B; B's investor earns B direct and A referral; nothing for anyone above A). |
| Commission settings by Super Admin | Working | Percent or fixed amount, plan, minimum investment, start and end date, on/off, highest allowed percentage (now a setting, not fixed at 25). Browser-tested. Every change is in the audit log (tests). Rules cannot be edited in place: you add a new one and end the old one. |
| Paid-commission recovery | Working | Admin screen shows agent, investment, amount, paid reference, status; "Money received" (needs proof) and "Do not recover" (needs reason); audit entries; notification to Super Admin. Tests + browser. Recovery is for the full amount only (no part-payments). |
| Agent dashboard | Working for commissions | Direct and referral totals separate, recruit list, masked customer name on referral rows (browser). Other agent pages (investors, investments, performance) tested in backend only. |
| Super Admin dashboard | Built, not verified | Commission page browser-tested. Other screens (about 28) not opened this session. |
| KYC and investor profile | Working (backend) | 5 KYC tests; profile edit browser-tested earlier. |
| Reports, statements, exports | Partly | Commission CSV and statement: browser-tested. Investor CSV and PDF statements: backend tests only. **Daily report: not built** (not yet confirmed as needed). |
| Notifications | Built, not verified | In-app notifications tested in backend. Real push needs a built app (EAS), not done. |
| Audit log and security | Working (backend) | Append-only database rules (9 tests), security tests (5). See section 4. |
| Business Accounts | Incomplete | Entering income and costs works. **Investor view showed RM 0.00 for every month and the admin "since the start" total was empty in an earlier browser test; not investigated.** |
| Share module (web `/shareholders`, `/investor/shares`, `/admin/shares`, mobile `shares.tsx`, 9 tests) | **Unneeded** | Hidden from menus, but the pages, API and tests still exist. It conflicts with the business understanding (no shares on the platform). Removal needs your approval. |

## 3. Missing and incomplete

1. KYC/AML Policy page and legal type.
2. Agent invitation link for recruiting agents.
3. Daily report (only if wanted).
4. Business Accounts figures bug (investor view).
5. Rule edit button for commission rules (optional).
6. Mobile download link / app-store links for the header.
7. About-page wording on the company's investments in other share companies (needs client text).
8. Malaysia-time handling in the admin plan date boxes.

## 4. Bugs and security

- Fixed today: How it works / About steps layout (CSS class `.steps` was defined twice).
- Found today: a request failed with "Server has closed the connection" during the full test run (the database host closes idle connections). I added keep-alive and a shorter idle time to the database pool. This reduces the risk; I cannot prove it is gone. The final full-suite result is below.
- Still open for you (not code): reset the Neon database password (it was shown in chat once), replace the default admin password, switch off TEST_MODE before real money, back up `FIELD_ENCRYPTION_KEY`, `HMAC_KEY`, `JWT_ACCESS_SECRET`.
- Real-money mode stays OFF until the legal documents and the company registration are in place.
- A paid commission is never silently changed when its investment is reversed; it becomes an open recovery.
- Referral rows hide the recruited agent's customer name from the recruiting agent.

## 5. Mobile app

Screens exist: login, register (agent code field added), forgot password, KYC, plans, deposit, withdraw, wallet, portfolio, reports, notifications, bank, security, support, profile edit, splash. **No agent screens and no admin screens** (agents use the website). Not run on a device this session; a typecheck passed. Push notifications do not work in Expo Go; they need an EAS build. Logo is a placeholder. A `shares.tsx` screen remains (unneeded).

## 6. Testing results

- Backend, full suite after commission work: **149/150**. The one failure was a database connection drop inside an unrelated investment test (log: "Server has closed the connection"); that file passes alone (11/11). A new full run after the pool fix and the recovery feature: see the end of this file.
- Commission + agents tests: 13/13 after recovery work.
- Browser (real Chrome, test database, test data): commission rules, highest-rate guard, filters, search, statement, CSV, approve, recovery, agent A and agent B screens; How it works / About layout at desktop and phone width.
- Not tested: mobile app on a device, push, email delivery (dev mode prints codes), the admin screens other than commission, the registration forms in a browser.

## 7. Prioritised remaining work

1. Wait for the final full-suite result; fix anything red.
2. Your decision: remove the unneeded share module (or leave it hidden).
3. KYC/AML Policy page (needs client text) and agent invitation link.
4. Investigate the Business Accounts RM 0.00 display.
5. Browser pass over every other admin and investor screen; fix what breaks.
6. Verify Malaysia-time inputs on plans.
7. Mobile: device test, EAS build, real logo, download link, then show "Mobile App" in the menu.
8. Before real money: the security items in section 4 and the legal documents.
