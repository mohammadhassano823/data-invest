# DataInvest: before real money

Real-money mode stays OFF until every box in section 1 is ticked. Only the developer switches `system.realMoneyMode`.

## 1. Legal and business (the client, not the code)
- [ ] A written answer to: where does the profit really come from? (data centre ownership, contracts, revenue)
- [ ] A Malaysian lawyer has reviewed the model. Taking money from the public to pay a fixed return can fall under the Capital Markets and Services Act, the Financial Services Act (deposit taking) and AMLA.
- [ ] Licence or written exemption, if the lawyer says one is needed
- [ ] A trust or segregated bank account for investor money
- [ ] Approved Terms, Privacy Policy, Risk Disclosure, Investor Agreement (replace the DRAFT texts)
- [ ] Client's written confirmation for: commission (`commission.enabled`), shares (`shares.enabled`), cooling-off days, company fee

## 2. Secrets and accounts (must be done by the owner)
- [ ] Reset the Neon database password (it was once pasted in a chat) and update `apps/api/.env`
- [ ] Back up `FIELD_ENCRYPTION_KEY`, `HMAC_KEY`, `JWT_ACCESS_SECRET` in a password manager. Losing `FIELD_ENCRYPTION_KEY` makes every stored ID and bank number unreadable.
- [ ] Replace the Super Admin password (`admin@i123` is for development only) and switch on the authenticator app (`/security`)
- [ ] `TEST_MODE` must be absent in production (it is ignored when `APP_ENV=production`)
- [ ] Real email service (Brevo, Resend or SMTP) under the client's account, set `SMTP_*` and `MAIL_FROM`. Until then OTP emails only appear in the developer log.
- [ ] Private S3 storage (`S3_*`) instead of the local `uploads` folder
- [ ] `CLAMAV_HOST=host:3310` if a ClamAV server is available. Without it, uploads still get the built-in checks (real file type, no scripts in PDFs, no hidden data after pictures).
- [ ] Payment gateway (FPX or DuitNow) account, if online payment is wanted. Today deposits are bank transfer with a receipt.

## 3. Hosting
- [ ] API and website behind HTTPS. Set `APP_ENV=production`, `WEB_ORIGINS=https://your-site`.
- [ ] The proxy in front must set `X-Forwarded-For`. The API trusts one proxy (`trust proxy 1`); the admin network list uses that address.
- [ ] Website `API_URL` points to the API
- [ ] Mobile `EXPO_PUBLIC_API_URL` points to the HTTPS API, then build with EAS

## 4. Backups and restore test (do before launch, then every quarter)
Neon keeps point-in-time history. To prove it works:
1. In the Neon console open the project, choose **Restore** (or create a branch from a past time).
2. Restore to a new branch, not over the live one.
3. Point a copy of the API at the branch (`DATABASE_URL`) and check: the books check (`/admin/settings` → Run it now) shows OK, an investor can log in, a statement PDF can be made.
4. Write the date and result in the log below. Delete the test branch.

Also keep the encryption keys (section 2) backed up separately from the database. A database backup without the keys cannot read IDs.

| Date | Restored to | Books check | Result | By |
|------|-------------|-------------|--------|----|
|      |             |             |        |    |

## 5. Monitoring
- The API writes every error with a code (`ERR-xxxxxxxx`) to its log. Send logs to a service the client can read (Better Stack, Datadog, Grafana Cloud).
- Add an uptime check on `GET /api/health`.
- The nightly books check (00:30 Malaysia) raises a notification to the Super Admin and an error log line when cash does not match what investors are owed. Alert on the log text `Reconciliation FAILED`.
- Add Sentry (or similar) to the website and the API for crashes.

## 6. Tests
- Automated: `pnpm --filter @datainvest/api test` runs in its own schema (`di_test`) and never touches real tables.
- A person from outside the team must run a penetration test before launch. This is not optional for a platform that holds money.

## 7. What is in place
Server-side money maths, double-entry ledger with append-only records, audit log, role isolation, idempotency, returns only from recorded real profit, losses with proof, live profit and loss, PDF statements, notifications, support and complaints, monthly reports, cooling-off, nightly books check, agents and commission (off by default), shares and dividends (off by default), authenticator 2FA for staff, auditor role, optional office-network limit, sessions and sign-in history, httpOnly cookie login for the website, upload checks, personal data export and account closure.
