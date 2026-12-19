# What is built, compared with the requirements document

Status: **Built and tested** = works in the browser/API tests. **Built, needs the client's input** = software ready, waiting for a business decision or an outside account.

| Area | Status |
|---|---|
| Public website (home, plans, plan details, FAQ, contact, legal pages, CMS sections) | Built and tested |
| Register / login / forgot password (investor, shareholder, agent), 2-step login for staff | Built and tested |
| Investor: wallet, deposit by bank transfer + receipt, withdrawal request, statements, notifications, profile, KYC, bank accounts | Built and tested |
| Invest in a plan (5-step wizard, agreement, locked plan version) | Built and tested |
| Admin: dashboard, approvals (deposits, KYC, withdrawals with checks), plans editor, content, legal, settings, audit, exports | Built and tested |
| Withdrawals: request, review, manual payment, proof, mark paid / failed / rejected | Built and tested (no payment gateway, as agreed) |
| Profit and loss: returns are paid only from recorded real profit | Built and tested |
| Business Accounts: units (online/offline), income, costs, losses with proof, cancel line, monthly summary, investor view | Built and tested |
| Agents: referral links/QR, commission records | Built and tested |
| Shareholders / holdings and certificates | Built, needs the client's rules |
| Ledger, audit log, locked records, role isolation, idempotency | Built and tested |
| Mobile app (Expo, iOS + Android) | Built, type-checked; **not yet run on a phone** |
| Real email, push, file storage, hosting | Built, needs the client's accounts |
| Real-money mode | Stays OFF until legal documents are approved |

## Not in scope (agreed): online payment gateway, second-person approval (one Super Admin only).

## Needs the client before real money
See CLIENT-QUESTIONS.md (profit source, legal opinion/licence, trust bank account, limits, countries). Returns are never guaranteed.
