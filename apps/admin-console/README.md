# LOOMA PAY — Separate Administration & Compliance Console (`@looma-pay/admin-console`)

Standalone back-office administration, financial controller, and compliance console for Looma Pay.

## Separation of Duties & Admin RBAC Roles

- `SUPER_AUDITOR`: Full visibility across double-entry ledger, trial balance verification, KYC/KYB compliance decisions, risk case management, settlement reconciliation, and immutable hash-chained audit logs.
- `ADMIN_FINANCE`: Ledger inspection, trial balance verification, settlement batching, and daily reconciliation.
- `ADMIN_COMPLIANCE`: Financial KYC/KYB review queue (enforcing that a Looma Social badge never counts as Financial KYC), AML/PEP screening, and risk alert adjudication.
- `ADMIN_OPS`: Operational monitoring, provider capability registry, and country routing inspection.
- **Non-Negotiable Rule #9**: No administrator role (`SUPER_AUDITOR`, `ADMIN_FINANCE`, `ADMIN_COMPLIANCE`, or `ADMIN_OPS`) can directly edit or delete a posted financial balance (`POST /v1/admin/accounts/:id/edit-balance` is permanently blocked).

## Routes

- `/admin` — Executive Ledger Integrity & Trial Balance Overview
- `/admin/users` — Looma Auth Identity Directory & Financial Profile Status
- `/admin/accounts` — Customer Liability & System Ledger Account Registry
- `/admin/transactions` — Global Immutable Transaction Monitor
- `/admin/ledger` — Double-Entry Chart of Accounts & Immutable Journal Lines (`SHA-256` Hash Chain)
- `/admin/merchants` — KYB Merchant Entities & Dual-Approval Policies
- `/admin/kyc` — Financial KYC Verification Queue (Ghana Card NIA & TIN Review)
- `/admin/compliance` — Safeguarding Policy & Regulatory Compliance Matrix
- `/admin/risk` — Velocity, Dual-Control & Fraud Risk Alert Queue
- `/admin/providers` — Payment Orchestration Provider Capability Registry
- `/admin/settlements` — Partner Clearing & Settlement Payables Batches
- `/admin/reconciliation` — Ledger vs. Provider Settlement Reconciliation Engine
- `/admin/audit` — Cryptographically Chained Immutable Audit Trail
- `/admin/settings` — Country Launch Configuration & Regulatory Guards
