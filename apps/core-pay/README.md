# LOOMA PAY — Core Application (`@looma-pay/core-pay`)

Unified **Personal Pay** and **Business Pay** application sharing the same Looma Pay project, financial ledger API (`/v1/*`), and Looma Auth OIDC session contract while differentiating features based on the authenticated user's roles and memberships.

## Architecture & Role Differentiation on Auth

1. **Personal Pay (`/personal/*`)**
   - Available to every authenticated Looma Auth user (`PERSONAL` account ownership).
   - Routes:
     - `/personal` — Financial Profile & Overview
     - `/personal/wallet` — Wallet Account Overview (Available, Pending Holds, Reserved, Posted)
     - `/personal/accounts` — Multi-Currency Account Provisioning (`GHS`, `USD`, `EUR`, `GBP`)
     - `/personal/transactions` — Immutable Double-Entry Transaction Ledger & Search
     - `/personal/send` — Internal Looma Transfers & Domestic Mobile Money / GHIPSS Transfers
     - `/personal/receive` — Shareable Personal Payment Links & QR Requests
     - `/personal/payment-methods` — Linked Mobile Money Wallets & Tokenized Cards (No CVV stored)
     - `/personal/subscriptions` — Recurring Mandates & Active Subscriptions
     - `/personal/security` — Passkey, MFA Enforcement & Financial KYC Verification
     - `/personal/settings` — Jurisdiction, Default Currency & Limits

2. **Business Pay (`/business/*`)**
   - Unlocked via Looma Auth business membership roles on the same authenticated session:
     - `OWNER`: Full treasury authority, payout initiation, dual-control payout approval, refund issuance, team management, and payout destination bank changes.
     - `ADMIN`: Payout initiation, dual-control payout approval, refund issuance, and team management.
     - `FINANCE_STAFF`: Can initiate payouts and refunds, and create payment links/checkout intents, but **cannot** approve dual-control high-value payouts or alter team roles.
     - `VIEWER`: Read-only access to business accounts, transactions, collections, and settlement reports; all write operations are blocked by client and server RBAC.
     - `NONE` (Personal Consumer Only): Users without a business membership see a Business KYB Onboarding Gate when visiting `/business/*`.
   - Routes:
     - `/business`, `/business/accounts`, `/business/transactions`, `/business/collections`, `/business/payouts`, `/business/refunds`, `/business/payment-links`, `/business/checkout`, `/business/team`, `/business/reports`, `/business/integrations`, `/business/settings`.
