# DataInvest: Re-audit under the corrected business model (Model B)

Date: 28 Dec 2026. Discovery and proposal only. No code, database or configuration was changed. Branch `adil-dev`.

## 0. Acknowledged correction
The business is an **investment intermediary**: collect money from Malaysian investors, invest it in shares or other approved investments of large international data centre companies, record real gains and losses, and report to investors. It is **not** rack rental, colocation or server hosting. IP ServerOne, Exabytes and rack economics are removed from the current requirements. Existing Business Accounts code (data centre categories) stays untouched as legacy.

## 1. What the existing system already supports (verified in schema and code)
The ledger and money flow were designed around a pooled-capital model, which fits Model B better than it fits plan-by-plan fixed returns:
- Ledger account types: INVESTOR_MONEY_BANK, COMPANY_BANK, CAPITAL_IN_BUSINESS, INVESTOR_AVAILABLE/RESERVED/INVESTED, RETURN_POOL, AGENT_PAYABLE, COMMISSION_COST, FEE_INCOME, OWNER_MONEY, EXTERNAL.
- Journal types: DEPOSIT_APPROVED, RESERVE, INVESTMENT_ACTIVATED, PRINCIPAL_SENT_TO_BUSINESS, PRINCIPAL_RETURNED_FROM_BUSINESS, PROFIT_RECEIVED, RETURN_PAID, PRINCIPAL_RETURNED, LOSS_RECORDED, WITHDRAWAL_PAID, COMMISSION_APPROVED/PAID, CORRECTION, REVERSAL.
- `BusinessCapitalMovement` (send to / receive from business, with proof) and `ProfitReceipt` (real profit received, proof required, source BUSINESS_ACTIVITY or OWNER_CONTRIBUTION) feed `RETURN_POOL`. `ProfitAllocation` links a receipt to each return. Returns are paid only after allocation (rule 8). `InvestmentLoss` records losses. Append-only triggers, audit log, idempotency.
- Mapping to Model B: "capital in business" = money deployed into the portfolio; "profit receipt" = dividends or realised gains actually received in cash; "loss" = realised loss.

## 2. Gaps for Model B
| Need | Today |
|---|---|
| Register of underlying holdings (company, exchange, ticker, quantity, cost, currency, broker) | Missing |
| Purchase and sale records with broker statements as proof, brokerage fees, FX rate | Missing |
| Valuation (market price over time) shown as memo, never as cash | Missing |
| Dividends received and realised gains as typed profit sources | ProfitSource only has BUSINESS_ACTIVITY and OWNER_CONTRIBUTION; needs DIVIDEND and REALISED_GAIN (enum migration) |
| Fair allocation of one profit receipt across many investors (pro rata by amount and time invested, or units/NAV) | Allocation is manual per return item; no pro-rata allocation tool |
| Investor return not predetermined | Plans carry FIXED_AMOUNT / PERCENT profit methods and a `ReturnSchedule`; under Model B these must be shown as "target/projection, not guaranteed" or replaced by "share of realised result" |
| Agent invitation code mandatory at registration | Missing (referral code optional) |
| Daily 12:00 to 12:00 plan | Supported by `opensAt/closesAt` and a per-minute KL-time cron; needs a clone-for-tomorrow tool and a test |
| Company fee / management fee income | `FEE_INCOME` account exists; fee rules not defined |

## 3. Reuse decisions
1. **Business Accounts module:** reusable as the company's own books (management fees, operating expenses, broker fees), not as the portfolio. Data centre categories remain as legacy; add a separate category set later if approved.
2. **Ledger:** reusable as is for deposits, capital deployed, profit received, losses, withdrawals and commissions. New journal types needed for BUY, SELL, DIVIDEND_RECEIVED, FEE, FX_DIFFERENCE (migration, approved first).
3. **Portfolio module:** needed. The existing `portfolio` code is the investor's own statements, not company holdings. New admin-only holdings module plus read-only investor "Where your money is invested" view.
4. **Shares module** (company's own shares, hidden): unrelated; keep hidden.
5. **Agents/commissions:** reusable; confirm commission basis (on deposit, on investment activation, on realised profit) and referral-on-referral.

## 4. Proposed design (not executed)
- Tables: `HoldingCompany`, `Holding`, `HoldingTrade` (BUY/SELL, qty, price, currency, fees, FX, proof, broker ref), `HoldingPrice` (valuation, memo), `FxRate`. Admin posts a trade; the ledger moves cash from COMPANY_BANK to CAPITAL_IN_BUSINESS at cost. Valuation never posts to ledger.
- Distribution: only realised cash (dividends, sale proceeds above cost) after fees. Pro rata by amount-days invested (or units/NAV if approved). Write a pre-approval "distribution preview" for the Super Admin, then post allocations in one transaction.
- Plans: keep as subscription windows into the pool. Each investment keeps its accepted terms forever. Public wording: "projected, not guaranteed; may be lower or zero; capital at risk".
- Investor views: wallet, investments, allocation share, realised results, holdings (company names, no live price promises), statements.
- Reports: daily and monthly holdings, cash vs invested vs distributed, reconciliation (`ReconciliationRun` exists).

## 5. Legal and regulatory blockers (not legal advice; Malaysian counsel required)
Collecting money from the public and investing it for them can be an "investment scheme" (SSM, Interest Schemes Act 2016) and may amount to fund management or dealing in securities needing a Capital Markets Services Licence (SC, CMSA 2007). Promised returns can be treated as deposit-taking (BNM, Financial Services Act 2013). Also: licensed broker and custody, nominee or trust structure, AML/CFT and KYC duties, advertising and disclosure rules, foreign investment and tax reporting, personal data. **Real-money mode stays OFF** until written legal advice and any required licence or registration exist. We will not build or show guaranteed or fixed returns (RM100 to RM180 in 28 days is not supportable by listed-share dividends or gains).

## 6. Impact summary
Backend: enum migration, holdings module, allocation service, mandatory invite code. Web admin: holdings and trades, distribution preview, daily plan clone. Web investor: invite step, plan countdown, holdings view, wording. Mobile: same. Database: additive migrations only, no destructive change.

## 7. Questions for Paul (simple English)
1. Which companies exactly? 2. Buy directly or through a licensed broker or another company? 3. Who legally owns the shares? 4. Where is investor money held before and after buying? 5. Is a return a share of dividends, of share price gains, or both? 6. How are profit and loss divided between investors? 7. What fees do you charge? 8. What if a share loses value or pays no dividend? 9. How can an investor withdraw if shares cannot be sold quickly? 10. Is the company registered, and does a lawyer approve this model? 11. Is agent registration code mandatory, and do agents earn on referred investors only or also on agents they bring? 12. Are daily plan amounts and periods your free choice or formula-based?

## 8. Recommendation
Do not implement Model B financial logic yet. Next: Paul's answers and a lawyer's opinion. Safe work under any model after approval: mandatory agent invitation code, daily-plan clone and KL-time tests, replacement of the fixed-return sample text with "sample only, not a promise". Then, once the model is confirmed, additive migrations for holdings, trades and allocation.

---
## Addendum (28 Dec 2026, corrected): confirmed facts, existing implementation, open questions
This addendum replaces the earlier version, which presented some of my assumptions as decisions. Sections 2 to 4 above (portfolio, trades, distribution of share gains) are withdrawn.

### A. Confirmed by the client (latest clarification)
1. The platform does NOT buy, sell, trade, track or manage shares. No broker, holdings or portfolio features.
2. The company only informs customers that it is invested in other share companies (informational).
3. The platform's purpose stays: investment plans, customer subscriptions, returns, daily plans, agents, commissions, OTP registration, admin operations, reports.
4. Daily plan: opens 12:00 Malaysia time, closes 12:00 next day; Super Admin sets amount, period (28, 60, 200 days or other) and terms daily; accepted terms never change for old investments.
5. Registration should need an agent registration code, with OTP. Commission and referral commission are wanted and must be configurable.

### B. Already written in the requirements document (41 pages, dated 17 Dec 2026), not new rules from me
- Page 1, rule 8: "Returns are paid only from recorded real profit with proof. One investor's money can never pay another investor's return." Rule 9: real-money features stay off until all legal documents are approved.
- Page 16 (7.6) and page 38: returns need a recorded profit receipt, allocated to the due return; the system refuses to pay a return before profit is recorded.
- Page 40: the example of 80% in 28 days "needs special care"; no plan may say "guaranteed" without lawful proof; no screen may show invented investors, payouts or licences. Required documents before real money: company registration, legal opinion, licence or exemption, an explanation of where the profit really comes from, investor agreement and risk disclosure, KYC/AML procedure, company bank account with investor money separate.
Whether the client approved this document in writing is not known to me; it is marked here as "in requirements document, client approval unconfirmed".

### C. Existing implementation (verified in code, not independently re-tested today)
Plans with versions and `opensAt`/`closesAt`, per-minute KL-time cron, plan copy; investments with accepted terms; returns paid via profit receipts and allocation (as the requirements document says); wallet, deposits, withdrawals; agents, referral code (optional), commission rules; OTP at email verification; Business Accounts (legacy data centre categories); admin and reports. Not yet built: mandatory agent code at registration, one-click "copy for tomorrow" daily plan tool, a test for the 12:00 rule.

### D. Unanswered business questions (not decided by me)
1. Where does the money for customer returns come from, and who proves it? (the requirements document also asks this)
2. Is the stated return (for example RM100 profit of RM80 in 28 days) a target, a projection, or a promise?
3. What happens to customers if actual profit is lower, or capital is lost?
4. Which share companies is the company invested in, and what documents may be shown to customers? (informational only, no platform tracking)
5. Registration order: agent code, OTP, KYC, first investment. Do agents earn on referred agents as well?
6. Is the company registered, and has a Malaysian lawyer approved the structure? (required before real-money mode)

### E. Not built or changed
No code, database or setting was changed by this audit. Nothing is recommended beyond the safe items the client confirmed (agent code registration, daily plan tool); these wait for approval.
