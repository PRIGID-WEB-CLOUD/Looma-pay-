# LOOMA PAY — Global Financial Technology & Payment Infrastructure

**Parent Organisation:** LOOMA GROUP  
**Repository:** `PRIGID-WEB-CLOUD/looma-pay`

LOOMA PAY is an independently deployable financial technology platform, double-entry accounting ledger, and payment orchestration system built for Looma Group and external B2C/B2B customers.

---

## 1. Non-Negotiable Financial Architecture Principles

1. **Integer Minor-Unit Precision (`BigInt`)**: Every monetary balance, fee, limit, and journal line is stored and computed in integer minor units (e.g., pesewas for `GHS`, cents for `USD`/`EUR`, pence for `GBP`). Floating-point arithmetic is strictly rejected at runtime (`src/core/money.ts`).
2. **Double-Entry Accounting Ledger (`src/core/ledger.ts`)**: Every balance change is posted via an atomic, immutable journal entry (`journal_entries` + `journal_lines`) where $\sum \text{DEBIT} = \sum \text{CREDIT}$ per currency.
3. **Immutability & Contra-Reversals**: Posted journal entries are deeply frozen (`Object.freeze`) and hashed with SHA-256. No endpoint exists to directly edit a customer's posted balance (`POST /v1/admin/accounts/:id/edit-balance` returns `403 Forbidden`). Refunds and corrections post contra-reversal journal entries.
4. **Separated Financial Lifecycle**: Payment authorization, double-entry ledger posting, external provider settlement, and reconciliation status are tracked independently on every transaction.
5. **Looma Auth Identity Contract**: Uses permanent Looma Auth OIDC subject identifiers (`looma_auth_id`). A Looma Social verification badge never counts as financial KYC.
6. **Regulatory & Partner Safeguards**: Launch-first configuration for Ghana (`GH` / `GHS`). All transactions in development/sandbox run through the `LOOMA_SANDBOX_SIM` provider and are explicitly flagged `is_simulated: true` (`settlement_status: SIMULATED_ONLY`). No real-money operation is enabled without partner credentials and regulatory authorization.

---

## 2. Workspaces & Routes

- **Personal Pay (`/personal`, `/personal/wallet`, `/personal/accounts`, `/personal/transactions`, `/personal/send`, `/personal/receive`, `/personal/payment-methods`, `/personal/subscriptions`, `/personal/security`, `/personal/settings`)**: Multi-currency wallets (`GHS`, `USD`, `EUR`, `GBP`), available/posted/pending-hold/reserved balances, internal & Mobile Money transfers, payment links, cryptographic receipts, and Tier-3 financial KYC submission.
- **Business Pay (`/business`, `/business/checkout`, `/business/accounts`, `/business/collections`, `/business/payouts`, `/business/refunds`, `/business/payment-links`, `/business/transactions`, `/business/team`, `/business/reports`, `/business/integrations`, `/business/settings`)**: Merchant settlement accounts, Looma Checkout payment intent generator & server-side confirmation simulator, dual-approval governance for high-value payouts ($\ge \text{GH₵}5,000.00$), contra-entry refunds, and RBAC team roles (`OWNER`, `ADMIN`, `FINANCE_STAFF`, `VIEWER`).
- **Looma Creator (`/creator`, `/creator/earnings`, `/creator/tips`, `/creator/subscriptions`, `/creator/payouts`, `/creator/analytics`)**: Signed service-to-service bridge with Looma Social, 90% Creator / 10% Platform double-entry revenue-sharing split, direct tips, and recurring subscription tiers.
- **Developer Portal (`/developers`, `/developers/apps`, `/developers/api-keys`, `/developers/webhooks`, `/developers/events`, `/developers/documentation`, `/developers/usage`)**: Application registration, SHA-256 hashed sandbox API keys, HMAC-SHA256 signed webhook deliveries with timestamp replay protection, and OpenAPI 3.1 specification (`/v1/openapi.json`).
- **Looma Pay Administration (`/admin`, `/admin/ledger`, `/admin/kyc`, `/admin/compliance`, `/admin/risk`, `/admin/providers`, `/admin/settlements`, `/admin/reconciliation`, `/admin/users`, `/admin/accounts`, `/admin/transactions`, `/admin/merchants`, `/admin/audit`, `/admin/settings`)**: Live trial-balance invariant verification, Chart of Accounts & Journal Entry line inspector, KYC review queue, AML/velocity risk alerts, payment provider readiness matrix, country registry, and tamper-evident audit logs.

---

## 3. Implementation Status Matrix

| Module | Status | Notes |
| :--- | :--- | :--- |
| **BigInt Money & Fee Engine** (`src/core/money.ts`) | **Implemented and tested** | Exact integer minor units, basis-point fee math, float rejection verified. |
| **Double-Entry Ledger Engine** (`src/core/ledger.ts`) | **Implemented and tested** | Balanced journals, holds, reserves, contra-reversals, SHA-256 hash chain. |
| **PostgreSQL Schema & Migrations** (`drizzle/0001_initial_looma_pay_schema.sql`, `src/db/schema.ts`) | **Implemented and tested** | All 36 required tables across Identity, Compliance, Ledger, Transactions, Providers, FX, Developers, and Security. |
| **Versioned REST API & OpenAPI** (`server.ts`) | **Implemented and tested** | `/v1/*` endpoints, `/v1/health`, `/v1/ready`, `/v1/openapi.json`. |
| **Sandbox Payment Provider & Checkout** (`LOOMA_SANDBOX_SIM`) | **Simulated** | End-to-end payment intents, server confirmation, 1.50% fee split, signed webhooks. |
| **Paystack & Flutterwave Ghana Adapters** | **Waiting for external partner integration** | Capability registry & clearing accounts prepared; awaiting partner API credentials. |
| **Ghana Partner Bank Live Settlement (GHIPSS)** | **Waiting for regulatory approval** | Safeguarded settlement structure modeled; live money disabled pending BoG approval. |

---

## 4. Running & Testing

```bash
# Install dependencies
npm install

# Run automated Unit, Accounting, and Security Invariant tests
npx --yes tsx --test src/core/ledger.test.ts

# Start full-stack server (API + Web UI on port 3000)
npm run dev

# Production build & start
npm run build
npm run start
```
