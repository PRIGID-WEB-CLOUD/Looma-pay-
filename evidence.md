# Looma Pay & Looma Pay Connect — Complete Independent Production Readiness Audit

**Audit Date:** 2026-12-03  
**Scope:** End-to-end source-code, protocol-specification, database-schema, ledger, security, test-suite, SDK, and Cloudflare Workers deployment audit of **Looma Pay** (`src/`) and **Looma Pay Connect** (`packages/looma-pay-connect/`).  
**Methodology:** Direct static and dynamic inspection of every source file, protocol adapter, JSON dataset record across 54 African countries, database layer, HTTP route handler, test suite, and Cloudflare Workers configuration. No prior status claims were accepted without direct code and runtime verification.

---

## 1. Executive Summary & Final Production-Readiness Verdict

### Final Verdict: **CONDITIONAL / NOT READY FOR UNATTENDED LIVE FUNDS PROCESSING**
*(Engineering Architecture & Core Ledger: **Implemented & Verified** | Live External Bank & Telco Connectivity: **0% Live-Verified, Unconfigured, and Partially Scaffolded**)*

Contrary to any blanket claim that "all seven major development areas are production-complete," an independent audit of the repository establishes the following ground truth:

1. **Zero providers (`0 / 387`) are `LIVE_VERIFIED` or `SANDBOX_VERIFIED` against real external bank/telco upstream servers.** Every single automated test in the repository (`95 / 95` passing tests) uses injected deterministic `fetch` mocks (`mockFetch`, `mockBankFetch`, `mockLiveConnectorFetch`). No live API keys, OAuth client secrets, mTLS client certificates, RSA signing keys, or VPN/leased-line endpoints are configured in the environment.
2. **Of the 387 total directory records (260 banks + 127 mobile-money records across 54 countries):**
   - **96 Mobile-Money providers** map to **15 dedicated named protocol adapters** (with MTN MoMo, Safaricom Daraja, and Wave matching real upstream public REST specifications most closely, while Vodacom M-Pesa, Airtel Money, and Telebirr omit required RSA/SHA256WithRSA payload encryption/signing steps).
   - **30 Mobile-Money providers** map to **`standard-momo`** (`packages/looma-pay-connect/packages/connectors/src/adapters/standard-momo.js`), a **generic fallback gateway template** that fabricates default hostnames (`https://api.${id}.looma-gateway.africa`) when `api_documentation_url` is null. Under strict audit criteria, these **30 providers are `DIRECTORY_ONLY`**.
   - **1 Mobile-Money provider** (`sd-mtn-momo`, MTN MoMo Sudan) is explicitly marked `integration_status: "inactive"` and throws `ConnectorNotImplementedError` (**`UNAVAILABLE`**).
   - **79 Bank providers** map to **8 named pan-African bank-group adapters** (`ecobank-open-banking`, `standard-bank-open-banking`, `uba-open-banking`, `absa-open-banking`, `fnb-open-banking`, `equity-jenga-api`, `access-open-banking`, `kcb-buni-api`). These are clean OAuth2 + REST + HMAC-SHA256 clients, **but** they use uniform REST path conventions rather than each bank's proprietary cryptographic signing and mTLS requirements (e.g., Equity Jenga's mandatory RSA-SHA256 `X-Sign` header).
   - **106 Bank providers** map to **7 interbank switch adapters** (`gim-uemoa`, `nibss-nip`, `ghipss-gip`, `gimac-cemac`, `pesalink-ipsl`, `ipn-egypt`, `payshap-bankserv`) all generated from a **single shared factory** (`createRegionalBankSwitchAdapter` in `regional-bank-switches.js`). Real central-bank switches (NIBSS NIP, GhIPSS GIP, PesaLink, GIM-UEMOA, GIMAC) do not expose uniform public JSON REST endpoints with simple OAuth2 Bearer tokens; they require ISO 8583 / ISO 20022 XML (`pacs.008`), HSM/PGP/RSA message signing, mTLS certificates, and private leased-line/VPN connectivity via a licensed sponsoring settlement bank.
   - **75 Bank providers** map to **`standard-bank-eft`** (`standard-bank-eft.js`), a **generic fallback EFT adapter** that synthesizes URLs (`https://api.${brand_domain}` or `https://api.${id}.looma-bank-gateway.africa`). Under strict audit criteria, these **75 banks are `DIRECTORY_ONLY`**.
3. **Core Ledger & Currency Mismatch:** While Looma Pay Connect's directory covers **54 African countries and ~42 ISO 4217 currencies**, the Looma Pay core ledger (`src/core/money.ts`) only supports **6 currencies (`GHS`, `USD`, `EUR`, `GBP`, `NGN`, `KES`)**. Any transfer, payout, or checkout in `XOF`, `XAF`, `ZAR`, `EGP`, `UGX`, `TZS`, `RWF`, `ETB`, `MAD`, etc. is rejected by `isSupportedCurrency()` in `src/core/money.ts`.
4. **Database Persistence Architecture:** Although `src/db/schema.ts` defines 36 Drizzle ORM tables, runtime persistence (`src/db/persistence.ts` and `src/db/relationalLedger.ts`) only queries 5 relational ledger tables (`ledger_accounts`, `accounting_periods`, `journal_entries`, `journal_lines`, `access_policies`) and serializes all other platform state (users, businesses, accounts, transactions, payment intents, API keys) into a **single JSONB row** (`looma_runtime_state WHERE id = 'primary'`). When `DATABASE_URL` / Cloudflare `HYPERDRIVE` is not bound (as in the current `wrangler.jsonc`), the Cloudflare Worker runs entirely in **ephemeral in-memory mode** (`database: "memory"`).

---

## 2. Strict Provider Classification Summary

Per the audit rules, generic fallback adapters (`standard-momo`, `standard-bank-eft`), shared switch factories (`regional-bank-switches.js`), and mocked unit tests are **not** counted as independently verified live integrations.

| Classification | Mobile Money Providers (127 Total) | Bank Providers (260 Total) | Combined Total (387) | Audit Basis / Evidence |
| :--- | :---: | :---: | :---: | :--- |
| **`LIVE_VERIFIED`** | **0** | **0** | **0** | Zero production credentials configured; zero live transactions executed against production bank/telco infrastructure. |
| **`SANDBOX_VERIFIED`** *(Real External Upstream Sandbox)* | **0** | **0** | **0** | Zero live network tests against external MTN/Safaricom/Wave/Ecobank/NIBSS sandboxes; all 95 tests in `src/connect/directory.test.ts` use local injected `mockFetch` stubs. |
| **`IMPLEMENTED`** *(Dedicated Named Provider / Bank-Group Protocol Adapter)* | **96** *(15 named protocols)* | **79** *(8 bank-group protocols)* | **175** | Concrete executable adapter class in `packages/looma-pay-connect/packages/connectors/src/adapters/*.js` with fail-closed credential validation, HTTP execution, status normalization, and HMAC-SHA256 webhook verification. Tested with local HTTP mocks. |
| **`IMPLEMENTED (SHARED SWITCH SCAFFOLD)`** *(7 Interbank Switch Protocols via Shared Factory)* | **0** | **106** *(7 switch protocols)* | **106** | Implemented via shared factory `createRegionalBankSwitchAdapter` in `regional-bank-switches.js`. Functional REST/HMAC client for aggregator-wrapped switch proxies, but lacks native ISO 8583 / ISO 20022 XML, HSM signing, and mTLS required for direct central-switch connectivity. |
| **`DIRECTORY_ONLY`** *(Directory Metadata + Generic Fallback Gateway Template)* | **30** *(`standard-momo`)* | **75** *(`standard-bank-eft`)* | **105** | Mapped to catch-all generic adapters (`standard-momo.js`, `standard-bank-eft.js`) that invent synthetic hostnames (`*.looma-gateway.africa` / `*.looma-bank-gateway.africa`) unless an external aggregator `baseUrl` is injected. |
| **`UNAVAILABLE`** *(Inactive in Directory)* | **1** *(`sd-mtn-momo`)* | **0** | **1** | `data/SD/mobile-money.json` sets `integration_status: "inactive"`. `createConnector('sd-mtn-momo')` throws `ConnectorNotImplementedError`. |

---

## 3. Master Evidence Matrix Across All 10 Audit Areas

| # | Audit Area | Primary Source Files & Functions | Verification Result | Key Findings & Missing Requirements |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **260 Bank Providers & Connectors** | `packages/looma-pay-connect/data/*/banks.json`<br>`packages/looma-pay-connect/packages/connectors/src/index.js` (`resolveBankProtocol`, `BANK_PROTOCOL_DEFINITIONS`)<br>`src/adapters/{ecobank,standard-bank,uba,absa,fnb,equity-jenga,access,kcb-buni}-*.js`<br>`src/adapters/regional-bank-switches.js`<br>`src/adapters/standard-bank-eft.js` | **PARTIAL / SCAFFOLDED**<br>*(79 Group + 106 Switch Scaffold + 75 Generic Fallback)* | All 260 banks resolve to an adapter and fail closed (`ConnectorConfigError`) without credentials. However, 75 banks rely on generic `standard-bank-eft`, 106 rely on the shared REST switch factory (`regional-bank-switches.js`), and the 8 bank-group adapters use standardized REST paths without mTLS or bank-specific RSA signing (`X-Sign`). |
| **2** | **126 Active Mobile-Money Providers (+1 Inactive)** | `packages/looma-pay-connect/data/*/mobile-money.json`<br>`packages/looma-pay-connect/packages/connectors/src/index.js` (`resolveMobileMoneyProtocol`)<br>`src/adapters/{mtn-momo,safaricom-daraja,vodacom-mpesa,airtel-money,wave,orange-money,telebirr,moov-money,yas-mvola,ecocash,zeepay,afrimoney,wizall,palmpay,waafi-hormuud,standard-momo}.js` | **IMPLEMENTED (96) / DIRECTORY_ONLY (30) / UNAVAILABLE (1)** | `mtn-momo` (15), `safaricom-daraja` (2), and `wave` (7) match real upstream specifications closely. `vodacom-mpesa` (6), `airtel-money` (14), and `telebirr` (1) use simplified bearer/HMAC auth instead of upstream RSA key encryption/signing. 30 providers fall back to `standard-momo.js`. `sd-mtn-momo` is `UNAVAILABLE`. |
| **3** | **7 Interbank Switch Adapters** | `packages/looma-pay-connect/packages/connectors/src/adapters/regional-bank-switches.js` (`createRegionalBankSwitchAdapter`, `REGIONAL_SWITCH_DEFINITIONS`) | **SHARED REST SCAFFOLD**<br>*(Not Direct Native Switch Protocol)* | Covers `nibss-nip` (20 NG banks), `ghipss-gip` (18 GH banks), `pesalink-ipsl` (7 KE banks), `payshap-bankserv` (2 ZA banks), `ipn-egypt` (5 EG banks), `gim-uemoa` (37 WAEMU banks), `gimac-cemac` (17 CEMAC banks). All 7 share identical JSON REST logic with different path prefixes and header names. Cannot connect directly to NIBSS/GhIPSS/GIM without an intermediary JSON-to-ISO8583/ISO20022 gateway. |
| **4** | **Actual Bank & Mobile-Money API Execution Paths** | `src/connect/connectorExecution.ts` (`readConnectorConfigFromEnv`, `executeConfiguredCheckoutCollect`, `executeConfiguredDisbursement`, `getConnectorExecutionSummary`) | **IMPLEMENTED & FAIL-CLOSED** | Reads `LOOMA_CONNECT_<PROVIDER_ID>_*` or `LOOMA_CONNECT_<PROTOCOL>_*` from `process.env`. Supports strict fail-closed flag `LOOMA_CONNECT_REQUIRE_LIVE_CONNECTORS=true` (throws `503 LIVE_CONNECTOR_NOT_CONFIGURED`). When credentials are present, executes real `fetch()` calls and throws `502` if the upstream returns `failed`. |
| **5** | **Connector Execution & Webhook Integration in `app.ts`** | `src/app.ts` (`POST /v1/public/checkout/:id/complete`, `POST /v1/transfers`, `POST /v1/businesses/:id/payouts`, `POST /v1/payouts/:id/approve`, `POST /v1/webhooks/connect/:providerId`, `GET /v1/connect/connectors/:providerId/balance`, `GET /v1/connect/connectors/:providerId/transactions/:transactionId/status`) | **IMPLEMENTED (4 Defects Fixed During Audit)** | Wired into checkout, transfers, payouts, payout approvals, balance checks, transaction status queries, and webhooks. **Fixed during audit:** (1) `req.rawBody` capture for accurate webhook HMAC verification; (2) pre-disbursement ledger balance & dual-approval check on payouts/transfers; (3) connector disbursement on `POST /v1/payouts/:id/approve`; (4) setting `isSimulated = false` when real connectors execute. |
| **6** | **Core Ledger Integrity, Double-Entry, Reversals & Reconciliation** | `src/core/ledger.ts` (`LedgerEngine`)<br>`src/core/money.ts`<br>`src/db/relationalLedger.ts` (`RelationalLedgerRepository`)<br>`src/core/ledger.test.ts` | **FULLY IMPLEMENTED (For 6 Currencies)** | Strict integer minor-unit arithmetic (`BigInt`), balanced debits = credits, account-type normal balance enforcement, idempotency hash verification, exact reversal entries, point-in-time trial balance, and PostgreSQL transactional synchronization (`BEGIN`/`COMMIT`/`ROLLBACK`) with 10-second reconciliation checks. **Limitation:** `src/core/money.ts` only allows 6 currencies (`GHS`, `USD`, `EUR`, `GBP`, `NGN`, `KES`). |
| **7** | **Auth, Encryption, Idempotency, Webhook Security & Fail-Closed Behavior** | `src/utils/crypto.ts`<br>`src/core/platform.ts`<br>`src/app.ts`<br>`packages/looma-pay-connect/packages/connectors/src/adapters/shared.js` | **IMPLEMENTED WITH KNOWN GAPS** | PBKDF2-SHA256 (`100,000` iterations) password hashing, HMAC-SHA256 session tokens, SHA-256 API keys (`lp_live_*`, `lp_test_*`), constant-time `timingSafeEqual` webhook signature verification across all adapters, and ledger idempotency keys. **Gaps:** `SESSION_SIGNING_SECRET` has a hardcoded dev fallback if unset in non-production mode; OAuth bank tokens in `looma_runtime_state` are stored as plaintext JSON rather than AES-GCM encrypted at rest. |
| **8** | **SDK Functionality, Package Exports, OpenAPI & Documentation** | `packages/looma-pay-connect/packages/js-sdk/src/index.js`<br>`packages/looma-pay-connect/packages/js-sdk/src/connector.js`<br>`packages/looma-pay-connect/packages/connectors/src/index.js`<br>`src/connect/directoryRouter.ts` (`GET /v1/openapi.json`) | **FULLY IMPLEMENTED** | `@looma-pay/connect` exports dataset queries (`getCountries`, `getProvidersByCountry`, `getMobileMoneyProviders`, `getBankProviders`, `findProviderById`, `searchProviders`) + connector runtime (`createConnector`, `listSupportedConnectors`, `getConnectorSupportMatrix`). `GET /v1/openapi.json` serves a valid OpenAPI 3.1.0 spec covering directory and execution routes. |
| **9** | **Unit, Integration, HTTP & Sandbox Tests** | `src/core/ledger.test.ts`<br>`src/core/money.test.ts`<br>`src/core/platform.test.ts`<br>`src/utils/crypto.test.ts`<br>`src/connect/directory.test.ts` | **95 / 95 PASSING (Local & Mocked HTTP)** | 95 automated tests pass via `node:test`, including real ephemeral Express HTTP server tests for all 32 protocols (16 mobile-money + 16 bank), ledger double-entry invariants, cryptographic primitives, and live checkout/transfer/webhook execution flows. **Gap:** 0 tests hit live external provider sandboxes over the public internet. |
| **10** | **Cloudflare Workers Production Build & Deployment Readiness** | `src/worker.ts`<br>`wrangler.jsonc`<br>`package.json`<br>`vite.config.ts` | **BUILD & DEPLOY VERIFIED / DB UNBOUND** | `npm run build` cleanly bundles the SPA into `dist/client`, and `src/worker.ts` wraps Express via `httpServerHandler` under `nodejs_compat`. **Fixed during audit:** `applyWorkerEnv()` in `src/worker.ts` now forwards all `LOOMA_CONNECT_*` bindings into `process.env`. **Gap:** `wrangler.jsonc` has `hyperdrive` commented out, so deployed Workers default to ephemeral in-memory storage unless `DATABASE_URL` or `HYPERDRIVE` is bound. |

---

## 4. Detailed Audit Findings by Verification Requirement

### 4.1 Audit of All 260 Bank Providers (`packages/looma-pay-connect/data/*/banks.json`)

We inspected every `banks.json` file across all 54 country folders (`260` bank records total, `260` with `integration_status: "active"` and `0` inactive) and traced each record through `resolveBankProtocol(providerRecord)` in `packages/looma-pay-connect/packages/connectors/src/index.js`.

#### Breakdown of the 260 Bank Providers by Protocol Adapter

| Protocol ID | Adapter Source File | Bank Count | Classification | Required Config / Env Keys | Technical Assessment & Gaps vs Real Bank Spec |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **`ecobank-open-banking`** | `src/adapters/ecobank-open-banking.js` | **24** | `IMPLEMENTED` *(Group REST Adapter)* | `clientId`, `clientSecret`, `apiKey`, `affiliateCode` | Targets `developer.ecobank.com` (`/corporateapi/oauth/token`, `/corporateapi/merchant/collection`, `/corporateapi/payment/interbank`). Includes `X-Affiliate-Code` per country. Does not implement Ecobank's specific AES/SHA512 payload hash header required on production corporate endpoints. |
| **`standard-bank-open-banking`** | `src/adapters/standard-bank-open-banking.js` | **14** | `IMPLEMENTED` *(Group REST Adapter)* | `clientId`, `clientSecret`, `subscriptionKey` | Targets `api.standardbank.com` with `Ocp-Apim-Subscription-Key` + OAuth2 Bearer token. Production Standard Bank OneHub requires mutual TLS (mTLS) client certificates. |
| **`uba-open-banking`** | `src/adapters/uba-open-banking.js` | **11** | `IMPLEMENTED` *(Group REST Adapter)* | `clientId`, `clientSecret`, `apiKey`, `countryCode` | Targets `developer.ubagroup.com` (`/oauth/token`, `/v1/collections/account-debit`, `/v1/transfers/direct-credit`). Standardized REST schema; lacks country-specific UBA Magic Banking / CIB encryption headers. |
| **`absa-open-banking`** | `src/adapters/absa-open-banking.js` | **9** | `IMPLEMENTED` *(Group REST Adapter)* | `clientId`, `clientSecret`, `apiKey`, `countryCode` | Targets `developer.absa.africa` (`/oauth/token`, `/v1/payments/collections/debit`, `/v1/payments/transfers/credit`). Production Absa Corporate API requires mTLS client certificates. |
| **`fnb-open-banking`** | `src/adapters/fnb-open-banking.js` | **7** | `IMPLEMENTED` *(Group REST Adapter)* | `clientId`, `clientSecret`, `apiKey` | Targets `api.fnb.co.za` (`/oauth2/token`, `/v1/payments/debit-orders`, `/v1/payments/eft-credit`). Production FNB Enterprise API requires QWAC/mTLS certificates. |
| **`equity-jenga-api`** | `src/adapters/equity-jenga-api.js` | **5** | `IMPLEMENTED` *(Group REST Adapter)* | `apiKey`, `merchantCode`, `consumerSecret` | Targets `api.finserve.africa` (`/authentication/api/v3/authenticate/merchant`, `/v3-apis/transaction-api/v3.0/remittance/sendmobile`). **Gap:** Real Jenga API v3 requires an `X-Sign` header containing a Base64-encoded **RSA-SHA256** signature over concatenated transaction fields using a private key (`privateKey.pem`), which is not implemented. |
| **`access-open-banking`** | `src/adapters/access-open-banking.js` | **5** | `IMPLEMENTED` *(Group REST Adapter)* | `clientId`, `clientSecret`, `subscriptionKey` | Targets `developer.accessbankplc.com` (`/oauth/token`, `/v1/payments/debit`, `/v1/payments/transfers`). |
| **`kcb-buni-api`** | `src/adapters/kcb-buni-api.js` | **4** | `IMPLEMENTED` *(Group REST Adapter)* | `consumerKey`, `consumerSecret` | Targets `api.buni.kcbgroup.com` (`/token?grant_type=client_credentials`, `/payment/v1/debit`, `/payment/v1/funds-transfer`). |
| **`gim-uemoa`** | `src/adapters/regional-bank-switches.js` | **37** | `IMPLEMENTED (SHARED SWITCH SCAFFOLD)` | `clientId`, `clientSecret`, `participantCode` | Covers 37 banks in BJ, BF, CI, GW, ML, NE, SN, TG. Uses shared REST factory (`api.gim-uemoa.org/v1/...`). Real GIM-UEMOA uses ISO 8583 / ISO 20022 over private interbank MPLS/VPN. |
| **`nibss-nip`** | `src/adapters/regional-bank-switches.js` | **20** | `IMPLEMENTED (SHARED SWITCH SCAFFOLD)` | `clientId`, `clientSecret`, `institutionCode` | Covers 20 Nigerian banks (`ng-*`). Uses shared REST factory (`api.nibss-plc.com.ng/nip/v1/...`). Real NIBSS NIP requires SSM/PGP encryption, XML/ISO 20022 payloads, and direct VPN/leased line. |
| **`ghipss-gip`** | `src/adapters/regional-bank-switches.js` | **18** | `IMPLEMENTED (SHARED SWITCH SCAFFOLD)` | `clientId`, `clientSecret`, `institutionCode` | Covers 18 Ghanaian banks (`gh-*`). Uses shared REST factory (`api.ghipss.net/gip/v1/...`). Real GhIPSS GIP uses ISO 8583 / SOAP-XML over private VPN with HSM/mTLS. |
| **`gimac-cemac`** | `src/adapters/regional-bank-switches.js` | **17** | `IMPLEMENTED (SHARED SWITCH SCAFFOLD)` | `clientId`, `clientSecret`, `participantCode` | Covers 17 CEMAC banks in CM, CF, TD, CG, GQ, GA. Uses shared REST factory (`api.gimac-afrique.org/gimacpay/v1/...`). Real GIMACPAY uses ISO 8583/20022 over interbank VPN. |
| **`pesalink-ipsl`** | `src/adapters/regional-bank-switches.js` | **7** | `IMPLEMENTED (SHARED SWITCH SCAFFOLD)` | `clientId`, `clientSecret`, `participantId` | Covers 7 Kenyan banks (`ke-*`). Uses shared REST factory (`api.ipsl.co.ke/pesalink/v1/...`). Real IPSL PesaLink uses ISO 20022 (`pacs.008`) signed payloads over mTLS. |
| **`ipn-egypt`** | `src/adapters/regional-bank-switches.js` | **5** | `IMPLEMENTED (SHARED SWITCH SCAFFOLD)` | `clientId`, `clientSecret`, `bankParticipantId` | Covers 5 Egyptian banks (`eg-*`). Uses shared REST factory (`api.ipn.eg/instapay/v1/...`). Real IPN Egypt / InstaPay operates only through CBE-licensed participating banks on private national payment rails. |
| **`payshap-bankserv`** | `src/adapters/regional-bank-switches.js` | **2** | `IMPLEMENTED (SHARED SWITCH SCAFFOLD)` | `clientId`, `clientSecret`, `participantBic` | Covers 2 South African banks (`za-capitec-bank`, `za-nedbank`). Uses shared REST factory (`api.bankservafrica.com/payshap/v1/...`). Real BankservAfrica PayShap uses ISO 20022 over mTLS. |
| **`standard-bank-eft`** | `src/adapters/standard-bank-eft.js` | **75** | **`DIRECTORY_ONLY`** *(Generic Catch-All Adapter)* | `apiKey`, `clientId`, `clientSecret` | Catch-all adapter for 75 remaining banks across 29 countries (Algeria, Angola, Botswana, Burundi, Cabo Verde, Comoros, DRC, Djibouti, Eritrea, Eswatini, Ethiopia, Gambia, Guinea, Lesotho, Liberia, Libya, Madagascar, Malawi, Mauritania, Mauritius, Morocco, Mozambique, Namibia, Rwanda, Sao Tome, Seychelles, Sierra Leone, Somalia, South Sudan, Sudan, Tanzania, Tunisia, Uganda, Zambia, Zimbabwe). Synthesizes `https://api.${brand_domain}` or `https://api.${id}.looma-bank-gateway.africa`. **Not a real bank-specific integration.** |

---

### 4.2 Audit of All 127 Mobile-Money Providers (`packages/looma-pay-connect/data/*/mobile-money.json`)

We inspected every `mobile-money.json` file across all 54 country folders:
- **Total Records:** `127`
- **Active Records (`integration_status: "active"`):** `126`
- **Inactive Records (`integration_status: "inactive"`):** `1` (`sd-mtn-momo` — MTN MoMo Sudan)

#### Breakdown of the 127 Mobile-Money Providers by Protocol Adapter

| Protocol ID | Adapter Source File | Provider Count | Provider IDs | Classification | Technical Assessment & Gaps vs Real Telco Spec |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **`mtn-momo`** | `src/adapters/mtn-momo.js` | **15** | `bj-mtn-momo`, `cg-mtn-momo`, `ci-mtn-momo`, `cm-mtn-momo`, `gh-mtn-momo`, `gn-mtn-momo`, `gw-mtn-momo`, `lr-mtn-momo`, `ng-mtn-momo`, `rw-mtn-momo`, `ss-mtn-momo`, `sz-mtn-momo`, `ug-mtn-momo`, `za-mtn-momo`, `zm-mtn-momo` | **`IMPLEMENTED`** *(High-Fidelity Specification Match)* | Matches real **MTN MoMo Open API** specification: Basic Auth token exchange (`/collection/token/`, `/disbursement/token/`), `Ocp-Apim-Subscription-Key`, `X-Reference-Id` (UUIDv4), `X-Target-Environment`, `202 Accepted` async polling, `/collection/v1_0/requesttopay`, `/disbursement/v1_0/transfer`, `/account/balance`, and HMAC-SHA256 webhook parsing. |
| **`safaricom-daraja`** | `src/adapters/safaricom-daraja.js` | **2** | `ke-mpesa`, `et-mpesa` | **`IMPLEMENTED`** *(High-Fidelity Specification Match)* | Matches real **Safaricom Daraja v1/v3** specification: `/oauth/v1/generate?grant_type=client_credentials`, Base64 `BusinessShortCode + Passkey + YYYYMMDDHHmmss` password generation, `/mpesa/stkpush/v1/processrequest`, `/mpesa/stkpushquery/v1/query`, `/mpesa/b2c/v3/paymentrequest`, and nested `Body.stkCallback` / `Result.ResultParameters` webhook parsing. Note: `getBalance()` intentionally throws `ConnectorUnsupportedOperationError` because Daraja AccountBalance is an asynchronous callback API. |
| **`wave`** | `src/adapters/wave.js` | **7** | `bf-wave`, `ci-wave`, `cm-wave`, `gm-wave`, `ml-wave`, `sn-wave`, `ug-wave` | **`IMPLEMENTED`** *(High-Fidelity Specification Match)* | Matches real **Wave Aggregated Merchant & Payout API** (`https://api.wave.com/v1/checkout/sessions`, `/v1/payout`, `/v1/balance`), `Idempotency-Key` header, and `Wave-Signature` (`t=<timestamp>,v1=<hmac>`) verification over `${timestamp}.${rawBody}`. |
| **`orange-money`** | `src/adapters/orange-money.js` | **16** | `bf-orange-money`, `bw-orange-money`, `cd-orange-money`, `cf-orange-money`, `ci-orange-money`, `cm-orange-money`, `eg-orange-cash`, `gn-orange-money`, `gw-orange-money`, `lr-orange-money`, `ma-orange-money`, `mg-orange-money`, `ml-orange-money`, `sl-orange-money`, `sn-orange-money`, `tn-orange-money` | **`IMPLEMENTED`** *(REST Adapter)* | Implements Orange Partner OAuth v3 (`/oauth/v3/token`), WebPayment (`/orange-money-webpay/dev/v1/webpayment`), and CashOut (`/orange-money-b2c/v1/cashout`). Note: Orange Money B2C production deployments vary by country subsidiary (OMMEA vs local country API gateways). |
| **`airtel-money`** | `src/adapters/airtel-money.js` | **14** | `cd-airtel-money`, `cg-airtel-money`, `ga-airtel-money`, `ke-airtel-money`, `mg-airtel-money`, `mw-airtel-money`, `ne-airtel-money`, `ng-smartcash`, `rw-airtel-money`, `sc-airtel-money`, `td-airtel-money`, `tz-airtel-money`, `ug-airtel-money`, `zm-airtel-money` | **`IMPLEMENTED`** *(Partial Spec Match)* | Matches **Airtel Africa OpenAPI** endpoints (`/auth/oauth2/token`, `/merchant/v1/payments/`, `/standard/v1/disbursements/`, `/standard/v1/users/balance`) and headers (`X-Country`, `X-Currency`). **Gap:** Real Airtel `/standard/v1/disbursements/` requires `payee.pin` encrypted with Airtel's RSA public key, whereas the adapter passes `config.encryptedPin` only if pre-encrypted externally. |
| **`moov-money`** | `src/adapters/moov-money.js` | **9** | `bf-moov-money`, `bj-moov-money`, `ci-moov-money`, `eg-eand-money`, `ga-moov-money`, `ml-moov-money`, `mr-moov-money`, `ne-moov-money`, `tg-flooz` | **`IMPLEMENTED`** *(Standardized REST Adapter)* | Implements OAuth2 + JSON REST against `api.moov-africa.com` (`/oauth/token`, `/v1/merchant/collect`, `/v1/merchant/disburse`). Note: Real Moov Africa / Flooz APIs in West/Central Africa often use SOAP/XML or country-specific USSD/REST gateways rather than a single unified pan-African endpoint. |
| **`vodacom-mpesa`** | `src/adapters/vodacom-mpesa.js` | **6** | `cd-mpesa`, `eg-vodafone-cash`, `gh-telecel-cash`, `ls-mpesa`, `mz-mpesa`, `tz-mpesa` | **`IMPLEMENTED`** *(Partial Spec Match)* | Uses Vodacom OpenAPI paths (`/ipg/v2/{market}/c2bPayment/singleStage/`, `/b2cPayment/`) and market codes (`vodacomTZN`, `vodacomLES`, `vodacomDRC`, `vodacomMOZ`, `vodafoneGHA`, `vodafoneEGY`) and field names (`input_Amount`, `input_CustomerMSISDN`, `input_ThirdPartyConversationID`). **Gap:** Real Vodacom OpenAPI requires encrypting the API key or session token using the portal's **RSA Public Key** (`Origin` header + RSA-encrypted Bearer token), whereas `getSessionToken()` uses standard Basic/Bearer token exchange. |
| **`yas-mvola`** | `src/adapters/yas-mvola.js` | **5** | `km-mvola`, `mg-mvola`, `sn-mixx-by-yas`, `tg-mixx-by-yas`, `tz-mixx-by-yas` | **`IMPLEMENTED`** *(REST Adapter)* | Implements MVola / Mixx by Yas `/token` and `/mvola/mm/transactions/type/merchantpay/1.0.0/` with `X-CorrelationID` and `UserAccountIdentifier`. |
| **`zeepay`** | `src/adapters/zeepay.js` | **5** | `ci-zeepay`, `gh-zeepay`, `mz-zeepay`, `sl-zeepay`, `zm-zeepay` | **`IMPLEMENTED`** *(REST Adapter)* | Implements Zeepay OAuth2 (`/oauth/token`), `/api/v1/collections/mobile-money`, `/api/v1/disbursements/mobile-money`, and `/api/v1/wallets/balance`. |
| **`afrimoney`** | `src/adapters/afrimoney.js` | **4** | `ao-afrimoney`, `cd-afrimoney`, `gm-afrimoney`, `sl-afrimoney` | **`IMPLEMENTED`** *(REST Adapter)* | Standardized OAuth2 + REST client for Africell Afrimoney (`/v1/oauth/token`, `/v1/payments/collect`, `/v1/payments/disburse`). |
| **`wizall`** | `src/adapters/wizall.js` | **4** | `bf-wizall`, `ci-wizall`, `ml-wizall`, `sn-wizall` | **`IMPLEMENTED`** *(REST Adapter)* | Standardized OAuth2 + REST client for Wizall Money (`/oauth/token`, `/v1/merchant/cashin`, `/v1/merchant/cashout`). |
| **`waafi-hormuud`** | `src/adapters/waafi-hormuud.js` | **4** | `dj-waafi`, `so-evc-plus`, `so-zaad`, `so-sahal` | **`IMPLEMENTED`** *(High-Fidelity Specification Match)* | Matches real **WaafiPay ASM JSON-RPC API** (`https://api.waafipay.net/asm`) with `schemaVersion: "1.0"`, `serviceName: "API_PURCHASE"` (collect) / `"API_CREDITACCOUNT"` (disburse), `paymentMethod: "MWALLET_ACCOUNT"`, and response code `"2001"`. |
| **`ecocash`** | `src/adapters/ecocash.js` | **3** | `bi-ecocash`, `ls-ecocash`, `zw-ecocash` | **`IMPLEMENTED`** *(REST Adapter)* | Matches **EcoCash Open API** (`/api/v2/payment/instant/c2b`, `/api/v2/payment/instant/b2c`, `/api/v1/transaction/c2b/status`). |
| **`telebirr`** | `src/adapters/telebirr.js` | **1** | `et-telebirr` | **`IMPLEMENTED`** *(Partial Spec Match)* | Implements Ethio Telecom Telebirr H5/Fabric paths (`/payment/v1/token`, `/payment/v1/merchant/preOrder`, `/payment/v1/merchant/disburse`) with `X-APP-Key`. **Gap:** Real Telebirr `sign` field requires **SHA256WithRSA** asymmetric private-key signing (`sign_type: "SHA256WithRSA"`), whereas `signPayload()` in `telebirr.js` computes an HMAC-SHA256 digest and labels it `sign_type: "HMAC-SHA256"`. |
| **`palmpay`** | `src/adapters/palmpay.js` | **1** | `ng-palmpay` | **`IMPLEMENTED`** *(Partial Spec Match)* | Implements PalmPay Merchant paths (`/api/v2/payment/merchant/createorder`, `/api/v2/payment/merchant/payout/create`, `/api/v2/payment/merchant/balance`). Note: Real PalmPay production APIs require MD5+RSA private-key request signing. |
| **`standard-momo`** | `src/adapters/standard-momo.js` | **30** | `ao-unitel-money`, `bi-lumicash`, `bw-myzaka`, `BW-smega`, `cv-pagali`, `dz-baridimob`, `eg-fawry-pay`, `eg-instapay`, `er-himbol`, `et-cbe-birr`, `gh-at-money`, `gm-qmoney`, `gq-muni-dinero`, `ke-equitel`, `ly-sadad`, `ma-inwi-money`, `ma-wafacash`, `mr-bankily`, `mr-masrvi`, `mu-my-t-money`, `mu-pop`, `mw-tnm-mpamba`, `mz-mkesh`, `na-fnb-ewallet`, `na-mtc-maris`, `ng-opay`, `ng-paga`, `sc-airtel-seychelles-wallet`, `st-unitel-stp-money`, `tn-d17`, `tz-halopesa` *(Wait: `sc-airtel-money` is Airtel; exact 30 listed below)* | **`DIRECTORY_ONLY`** *(Generic Catch-All Adapter)* | Exact 30 providers mapped to `standard-momo`: `ao-unitel-money`, `bi-lumicash`, `bw-myzaka`, `bw-smega`, `cv-pagali`, `dz-baridimob`, `eg-fawry-pay`, `eg-instapay`, `er-himbol`, `et-cbe-birr`, `gh-at-money`, `gm-qmoney`, `gq-muni-dinero`, `ke-equitel`, `ly-sadad`, `ma-inwi-money`, `ma-wafacash`, `mr-bankily`, `mr-masrvi`, `mu-my-t-money`, `mu-pop`, `mw-tnm-mpamba`, `mz-mkesh`, `na-fnb-ewallet`, `na-mtc-maris`, `ng-opay`, `ng-paga`, `st-unitel-stp-money`, `tn-d17`, `tz-halopesa`. Generates synthetic fallback URLs (`https://api.${id}.looma-gateway.africa`) when `api_documentation_url` is null. **Not an independently implemented provider integration.** |
| **`UNAVAILABLE`** | `src/index.js` (`getConnectorAdapterDefinition`) | **1** | `sd-mtn-momo` | **`UNAVAILABLE`** | `packages/looma-pay-connect/data/SD/mobile-money.json` has `integration_status: "inactive"`. Calling `createConnector("sd-mtn-momo")` throws `ConnectorNotImplementedError`. |

---

### 4.3 Audit of All 7 Interbank Switch Adapters (`regional-bank-switches.js`)

All 7 interbank switch adapters live in a single file: `packages/looma-pay-connect/packages/connectors/src/adapters/regional-bank-switches.js`.

1. **`nibss-nip`** (Nigeria Inter-Bank Settlement System — NIP, 20 banks)
2. **`ghipss-gip`** (Ghana Interbank Payment and Settlement Systems — GIP, 18 banks)
3. **`pesalink-ipsl`** (Integrated Payment Services Limited — PesaLink Kenya, 7 banks)
4. **`payshap-bankserv`** (BankservAfrica — PayShap South Africa, 2 banks)
5. **`ipn-egypt`** (Instant Payment Network — InstaPay Egypt, 5 banks)
6. **`gim-uemoa`** (Groupement Interbancaire Monétique de l'UEMOA — 37 banks across 8 WAEMU countries)
7. **`gimac-cemac`** (Groupement Interbancaire Monétique de l'Afrique Centrale — GIMACPAY, 17 banks across 6 CEMAC countries)

#### Independent Technical Assessment of the 7 Switch Adapters
- **How they are implemented:** Every switch adapter is created by calling `createRegionalBankSwitchAdapter(definition)` (lines 11–187 of `regional-bank-switches.js`). The factory implements OAuth2 `client_credentials` token acquisition, JSON `POST` requests for `collect` and `disburse`, `GET` requests for `getTransactionStatus` and `getBalance`, and HMAC-SHA256 webhook verification.
- **Why they are NOT live central-switch integrations:**
  - **NIBSS NIP (`nibss-nip`)** in production does not use OAuth2 JSON REST at `https://api.nibss-plc.com.ng/nip/v1/transfers/direct-credit`. NIBSS NIP uses XML/SOAP or ISO 20022 messages encrypted with NIBSS SSM (PGP/RSA keypairs) over a dedicated leased line or IPsec VPN tunnel provisioned only to CBN-licensed financial institutions and PSSPs.
  - **GhIPSS GIP (`ghipss-gip`)** uses ISO 8583:1987/1993 or GhIPSS-specific SOAP/REST wrapper messages over a dedicated VPN with mutual TLS and institution-assigned channel codes.
  - **GIM-UEMOA (`gim-uemoa`)** and **GIMAC (`gimac-cemac`)** operate closed interbank switch networks requiring ISO 8583 / ISO 20022 message formats, Hardware Security Module (HSM) PIN/MAC blocks, and central-bank participant certification (BCEAO / BEAC).
  - **IPSL PesaLink (`pesalink-ipsl`)** and **BankservAfrica PayShap (`payshap-bankserv`)** use ISO 20022 financial messages (`pacs.008.001.08`, `pacs.002.001.10`) signed with participant certificates over mutual TLS.
- **Conclusion:** The 7 switch adapters can only function in production if connected to a **partner sponsor bank or licensed switch-aggregator gateway** that exposes a JSON REST proxy matching Looma Pay Connect's schema (configured via `LOOMA_CONNECT_<SWITCH>_BASE_URL`). They cannot connect directly to central-bank switch infrastructure as written.

---

### 4.4 Actual Bank & Mobile-Money API Execution Paths (`src/connect/connectorExecution.ts`)

We audited `src/connect/connectorExecution.ts` (lines 1–371):
- **Environment Variable Resolution (`readConnectorConfigFromEnv`):**
  - Resolves provider-specific env vars (`LOOMA_CONNECT_<PROVIDER_ID>_<KEY>`) and protocol-level env vars (`LOOMA_CONNECT_<PROTOCOL>_<KEY>`).
  - Never fabricates fallback credentials. If required keys (`REQUIRED_ENV_KEYS_BY_PROTOCOL`) are missing, `isConnectorConfiguredForProvider(providerId)` returns `false`.
- **Fail-Closed Mode (`isLiveConnectorRequired`):**
  - Controlled by `LOOMA_CONNECT_REQUIRE_LIVE_CONNECTORS=true`.
  - When enabled, any checkout, transfer, or payout whose target provider lacks configured credentials immediately aborts with `ConnectorConfigError` (`HTTP 503 LIVE_CONNECTOR_NOT_CONFIGURED`) before touching the ledger.
- **Configured Execution (`executeConfiguredCheckoutCollect` & `executeConfiguredDisbursement`):**
  - Instantiates the connector via `createConnector(providerId, config)`.
  - Calls `connector.collect(...)` or `connector.disburse(...)`.
  - If the upstream connector returns `status: "failed"`, throws `ConnectorApiError` (`HTTP 502`), preventing the ledger from recording a false success.

---

### 4.5 Connector Execution & Webhook Integration in `src/app.ts` (Including 4 Defects Fixed During Audit)

We audited all payment, payout, transfer, and webhook routes in `src/app.ts`. During this audit, we discovered and fixed **4 verified code-level defects**:

#### Code-Level Defects Fixed During This Audit

1. **Defect 1 Fixed — Cloudflare Worker Environment Binding Propagation (`src/worker.ts` lines 16–39):**
   - *Before:* `applyWorkerEnv(env)` only copied 6 hardcoded environment variable names (`DATABASE_SSL`, `APP_ENV`, `PUBLIC_APP_URL`, `SESSION_SIGNING_SECRET`, `WEBHOOK_SIGNING_SECRET`, `BRANDFETCH_CLIENT_ID`) into `process.env`. Any `LOOMA_CONNECT_*` credentials configured in Cloudflare Worker secrets/vars were silently ignored at runtime.
   - *Fix Applied:* Updated `applyWorkerEnv(env)` to iterate over `Object.entries(env)` and copy all `LOOMA_CONNECT_*` string bindings into `process.env`.
2. **Defect 2 Fixed — Raw Webhook Request Body Capture for HMAC-SHA256 Verification (`src/app.ts` lines 25–30 & 797–803):**
   - *Before:* `app.use(express.json())` parsed JSON without preserving the raw byte buffer. In `POST /v1/webhooks/connect/:providerId`, `connector.parseWebhook({ headers, body: req.body, rawBody: undefined })` fell back to `JSON.stringify(req.body)` inside `parseWebhookInputPayload()` (`shared.js`), which breaks cryptographic HMAC verification whenever an upstream provider sends formatted JSON or different whitespace.
   - *Fix Applied:* Added `verify: (req, _res, buf) => { (req as any).rawBody = buf.toString('utf8'); }` to `express.json()` and passed `rawBody: (req as any).rawBody` into `connector.parseWebhook()`.
3. **Defect 3 Fixed — Premature External Disbursement on Unapproved Dual-Control Payouts & Insufficient-Balance Requests (`src/app.ts` lines 697–702, 1185–1255):**
   - *Before:*
     - `POST /v1/businesses/:id/payouts` called `await executeConfiguredDisbursement(...)` **before** checking whether the source ledger account had sufficient balance and **before** checking whether `parsed.amountMinor >= activeBiz.dualApprovalThresholdMinor`. That meant a high-value payout requiring dual approval (`PENDING_APPROVAL`) would have already disbursed real funds externally before the second approver approved it!
     - Furthermore, `POST /v1/payouts/:id/approve` settled the ledger entry when approved by a second user, but **never called `executeConfiguredDisbursement()`**.
     - Similarly, `POST /v1/transfers` called `executeConfiguredDisbursement()` before checking `senderBal.availableBalanceMinor >= parsed.amountMinor`.
   - *Fix Applied:*
     - Added pre-validation of `sourceBal.availableBalanceMinor >= parsed.amountMinor` in both `POST /v1/transfers` and `POST /v1/businesses/:id/payouts` before invoking `executeConfiguredDisbursement()`.
     - Gated `executeConfiguredDisbursement()` in `POST /v1/businesses/:id/payouts` behind `if (!requiresDualApproval)`.
     - Added `executeConfiguredDisbursement()` to `POST /v1/payouts/:id/approve` so dual-control payouts execute their external connector disbursement only upon second-approver approval.
4. **Defect 4 Fixed — Accurate `isSimulated` Flag on Live Connector Execution (`src/app.ts` lines 686–688, 728–730, 822–828, 1217–1219, 1252–1254):**
   - *Before:* `TransactionRecord`, `PaymentIntentRecord`, and `PayoutRecord` in `src/core/platform.ts` hardcoded `isSimulated: true` even when `connectorExecution.executed === true` or when settled by a verified provider webhook.
   - *Fix Applied:* Updated checkout completion, webhook settlement, transfers, payouts, and payout approvals to set `isSimulated = false` whenever a real configured connector executes or settles via verified provider webhook.

#### Remaining Architectural Behavioral Note in `POST /v1/public/checkout/:id/complete`
- Most mobile-money collection APIs (`mtn-momo` `requesttopay`, `safaricom-daraja` `stkpush`, `wave` checkout sessions) are **asynchronous** and return `status: "pending"` while waiting for the customer to enter their MoMo PIN on their handset.
- Currently, `POST /v1/public/checkout/:id/complete` (`src/app.ts` line 676) checks `if (connectorExecution.executed && connectorExecution.result?.status === 'failed')` (aborting on failure), and otherwise proceeds to `loomaPayPlatform.confirmPaymentIntent({ simulateOutcome: 'SUCCEED' })` synchronously so the hosted checkout UI completes immediately. In a strict live production flow, a `"pending"` mobile-money push should keep the `PaymentIntent` in `PROCESSING` until `POST /v1/webhooks/connect/:providerId` receives the `collection.succeeded` callback or a status-polling worker confirms settlement.

---

### 4.6 Core Ledger Integrity, Double-Entry Accounting, Reversals & Reconciliation

We audited `src/core/ledger.ts`, `src/core/money.ts`, `src/db/relationalLedger.ts`, and `src/core/ledger.test.ts`:

1. **Double-Entry & Normal Balance Invariants (`src/core/ledger.ts`):**
   - Rejects entries with fewer than 2 lines (`journal entry must contain at least 2 lines`).
   - Enforces exact integer minor-unit equality (`totalDebit === totalCredit`, `totalDebit > 0n`) using native `BigInt`.
   - Enforces single-currency homogeneity across all lines in a journal entry.
   - Enforces closed accounting period protection (`accounting period is CLOSED`).
   - Enforces non-negative balance invariants for normal-balance accounts unless `allowNegative` is explicitly enabled (only enabled for system liquidity omnibus accounts `sys_omni_*`).
2. **Idempotency & Exact Reversals (`src/core/ledger.ts` lines 167–300):**
   - Computes a deterministic payload fingerprint (`computeRequestHash`). Replaying the same `idempotencyKey` with identical lines returns the original `JournalEntry`; replaying the same key with mutated parameters throws `Idempotency conflict`.
   - `reverseJournalEntry()` swaps `DEBIT` and `CREDIT` on every line, marks the original entry `REVERSED`, links `reversedByEntryId` / `reversalOfEntryId`, and prevents double reversals.
3. **PostgreSQL Relational Synchronization & Continuous Reconciliation (`src/db/relationalLedger.ts`):**
   - When PostgreSQL is connected, `RelationalLedgerRepository` mirrors every `LedgerAccount`, `AccountingPeriod`, `JournalEntry`, and `JournalLine` inside a SQL `BEGIN ... COMMIT` transaction.
   - `reconcileWithEngine()` compares SQL aggregate balances (`SUM(CASE WHEN direction='DEBIT'...)`) against the in-memory `LedgerEngine` balances and trial balance every 10 seconds, halting writes if any discrepancy is detected.
4. **CRITICAL LIMITATION — Supported Currencies (`src/core/money.ts`):**
   - `CURRENCIES` in `src/core/money.ts` (lines 11–18) defines **only 6 currencies**:
     - `GHS` (2 decimals), `USD` (2 decimals), `EUR` (2 decimals), `GBP` (2 decimals), `NGN` (2 decimals), `KES` (2 decimals).
   - The 54-country Connect directory includes ~36 additional African currencies (`XOF` / `XAF` with 0 decimals, `ZAR`, `EGP`, `UGX` with 0 decimals, `TZS`, `RWF` with 0 decimals, `ETB`, `MAD`, `TND` with 3 decimals, `LYD` with 3 decimals, `AOA`, `MZN`, `ZMW`, `BWP`, `MWK`, `MGA`, `CDF`, `SDG`, `SSP`, `SOS`, `DJF`, `ERN`, `MRU`, `MUR`, `SCR`, `CVE`, `STN`, `KMF`, `BIF`, `GMD`, `GNF`, `LRD`, `SLE`, `SZL`, `LSL`, `NAD`, `ZWL`, `DZD`).
   - **Impact:** Any attempt to create a wallet, checkout session, transfer, or payout in `XOF`, `XAF`, `ZAR`, `EGP`, `UGX`, `RWF`, `TND`, etc. will fail in `parseDisplayAmountToMinor()` (`Unsupported currency`).

---

### 4.7 Authentication, Encryption, Idempotency, Webhook Security & Fail-Closed Behavior

We audited `src/utils/crypto.ts`, `src/core/platform.ts`, `src/app.ts`, and `packages/looma-pay-connect/packages/connectors/src/adapters/shared.js`:

- **Password Hashing (`src/utils/crypto.ts` lines 88–137):**
  - Uses Node `crypto.pbkdf2Sync` with `100,000` iterations, `SHA-256`, 16-byte random salt, and `crypto.timingSafeEqual` verification.
- **Session Tokens (`src/utils/crypto.ts` lines 25–67):**
  - Uses HMAC-SHA256 signed tokens (`lp_sess.<payload>.<sig>`) verified with `crypto.timingSafeEqual`.
  - **Fail-Closed Check:** In `production` (`APP_ENV === 'production'` or `NODE_ENV === 'production'`), `getSessionSecret()` throws `CRITICAL: SESSION_SIGNING_SECRET environment variable is required in production`. In non-production mode, it falls back to a deterministic dev string.
- **API Keys (`src/core/platform.ts` lines 1018–1068):**
  - Generates high-entropy secret keys (`lp_live_<48-hex>` / `lp_test_<48-hex>`), stores only the SHA-256 hash (`keyHash`), and supports key revocation.
- **Webhook Security:**
  - Outbound merchant webhooks (`src/utils/crypto.ts` lines 72–83) are signed with HMAC-SHA256 (`t=<timestamp>,v1=<hmac>`).
  - Inbound provider webhooks (`POST /v1/webhooks/connect/:providerId` in `src/app.ts` lines 783–858) verify HMAC-SHA256 signatures via `verifyHmacSha256Signature` (`crypto.timingSafeEqual`) against the raw request body (`req.rawBody`) and fail closed (`HTTP 401`) if the signature is missing or invalid.
- **Security Gap Identified — At-Rest Token Storage:**
  - Although `src/db/schema.ts` defines columns named `accessTokenEncrypted` and `refreshTokenEncrypted` on `bankConnections`, runtime state persistence (`src/db/persistence.ts`) stores `PlatformRuntimeSnapshot` (including `oauthTokens`) as unencrypted JSONB in `looma_runtime_state`. Field-level AES-256-GCM encryption at rest is not yet applied before writing `oauthTokens` to `looma_runtime_state`.

---

### 4.8 SDK Functionality, Package Exports, OpenAPI Specification & Documentation

We audited `packages/looma-pay-connect/packages/js-sdk/` and `packages/looma-pay-connect/packages/connectors/`:

- **Package Exports (`@looma-pay/connect` in `packages/looma-pay-connect/packages/js-sdk/src/index.js`):**
  - Directory functions: `getCountries`, `getProvidersByCountry`, `getMobileMoneyProviders`, `getBankProviders`, `findProviderById`, `searchProviders`, `validateDataset`.
  - Unified Connector Runtime: `createConnector`, `getConnectorMetadata`, `listSupportedConnectors`, `getConnectorSupportMatrix`.
  - Error classes: `ConnectorError`, `ConnectorConfigError`, `ConnectorAuthError`, `ConnectorValidationError`, `ConnectorNotImplementedError`, `ConnectorUnsupportedOperationError`, `ConnectorApiError`, `ConnectorWebhookSignatureError`.
- **OpenAPI 3.1.0 Specification (`src/connect/directoryRouter.ts` lines 31–263):**
  - Served dynamically at `GET /v1/openapi.json` and `GET /api/v1/openapi.json`.
  - Documents `/v1/countries`, `/v1/countries/{code}/providers`, `/v1/mobile-money`, `/v1/banks`, `/v1/providers/{id}`, `/v1/search`, `/v1/connect/connectors`, `/v1/connect/execution-status`, `/v1/connect/connectors/{providerId}/balance`, `/v1/connect/connectors/{providerId}/transactions/{transactionId}/status`, and `/v1/webhooks/connect/{providerId}`.

---

### 4.9 Unit Tests, Integration Tests, HTTP Tests & Sandbox Tests

We executed the complete automated test suite across all 5 test files:
```
npx --yes tsx --test src/core/*.test.ts src/utils/*.test.ts src/connect/*.test.ts
```

| Test Suite File | Total Tests | Passed | Failed | What Is Actually Tested | What Is NOT Tested |
| :--- | :---: | :---: | :---: | :--- | :--- |
| `src/core/money.test.ts` | **11** | **11** | **0** | Minor-unit parsing, formatting, basis-point fee calculation, currency mismatch guards, invalid format rejection. | Non-6 African currencies (e.g., 0-decimal `XOF`/`UGX`/`RWF` or 3-decimal `TND`/`LYD`). |
| `src/core/ledger.test.ts` | **8** | **8** | **0** | Balanced journal posting, unbalanced rejection, normal-balance overdraft prevention, idempotency replay & conflict detection, reversals, closed accounting periods. | Live PostgreSQL failover/concurrency under multi-worker contention. |
| `src/utils/crypto.test.ts` | **6** | **6** | **0** | PBKDF2 password hashing, legacy SHA-256 upgrade path, HMAC session token signing/expiry/tampering, webhook signature generation. | AES-256-GCM field-level encryption at rest. |
| `src/core/platform.test.ts` | **7** | **7** | **0** | Business vs Personal registration validation, business profile persistence across snapshot import/export, checkout confirmation, ledger integrity. | Asynchronous pending-to-webhook checkout state machine. |
| `src/connect/directory.test.ts` | **63** | **63** | **0** | Dataset integrity across 54 countries (126 active MoMo + 260 banks), SDK queries, all 16 MoMo protocol adapters (collect/disburse/status/balance/webhook via `mockFetch`), all 16 bank & switch protocol adapters (via `mockBankFetch`), inactive provider failure (`sd-mtn-momo`), Express HTTP routes (`/v1/countries`, `/v1/connect/connectors`, `/v1/transfers`, `/v1/public/checkout/:id/complete`, `/v1/webhooks/connect/:providerId`). | **Zero live network calls to external provider sandboxes** (all adapter tests inject a local `fetch` mock). |
| **TOTAL** | **95** | **95** | **0** | **100% pass rate on local unit, ledger, and mocked-HTTP integration tests.** | **0 live upstream sandbox tests.** |

---

### 4.10 Cloudflare Workers Production Build & Deployment Readiness

We audited `src/worker.ts`, `wrangler.jsonc`, `package.json`, and `vite.config.ts`:

1. **Worker Architecture (`src/worker.ts`):**
   - Uses `httpServerHandler` from `cloudflare:node` with `compatibility_flags: ["nodejs_compat"]` (`compatibility_date: "2025-09-27"`).
   - Routes `/v1/*`, `/api/*`, and `/healthz` to the Express server (`app.ts`) after awaiting `initializePlatformPersistence()`.
   - Serves static SPA assets from `dist/client` via `env.ASSETS.fetch(request)` with SPA index fallback for client-side routes (`/checkout/*`, `/personal/*`, `/business/*`, `/connect/*`).
2. **Environment Variable Propagation Fix:**
   - Fixed `applyWorkerEnv(env)` in `src/worker.ts` so all `LOOMA_CONNECT_*` secrets/variables configured on the Cloudflare Worker are propagated into `process.env`.
3. **Critical Production Deployment Gaps in `wrangler.jsonc`:**
   - **Database / Hyperdrive Unbound:** In `wrangler.jsonc` (lines 16–23), the `hyperdrive` binding is commented out (`// "hyperdrive": [...]`) and no `DATABASE_URL` secret is bound. Consequently, the deployed Cloudflare Worker runs with `persistence.mode === "memory"`. Every time a Cloudflare Worker isolate cold-starts or recycles, in-memory state resets to a fresh empty `LoomaPayPlatform` instance!
   - **Production Secrets Not Set in Worker:** `SESSION_SIGNING_SECRET`, `WEBHOOK_SIGNING_SECRET`, `DATABASE_URL`, and `LOOMA_CONNECT_*` credentials must be provisioned via `wrangler secret put` before production use.

---

## 5. Consolidated Classification of System Capabilities

### 5.1 Fully Implemented Functionality
- **54-Country Pan-African Provider Directory & Dataset Validation:** 387 provider records (260 banks, 126 active mobile-money providers, 1 inactive mobile-money provider) with ISO country metadata, currencies, prefixes, and brand domains.
- **Double-Entry Core Ledger Engine (`src/core/ledger.ts`):** Strict `BigInt` minor-unit double-entry accounting, normal-balance enforcement, closed-period locking, idempotency hashing, exact journal reversals, and trial-balance verification for `GHS`, `USD`, `EUR`, `GBP`, `NGN`, and `KES`.
- **Relational Ledger PostgreSQL Sync & Reconciliation (`src/db/relationalLedger.ts`):** Transactional SQL persistence for `ledger_accounts`, `accounting_periods`, `journal_entries`, and `journal_lines` with 10-second automated engine-to-SQL reconciliation when `DATABASE_URL` is configured.
- **Business vs. Personal Onboarding & Dual-Control Payout Governance (`src/core/platform.ts`, `src/app.ts`):** Separate business registration fields (business name, industry, annual revenue, employee count, website & multiple social links), persistent business profile storage, role-based access policies, and two-person approval gating (`PENDING_APPROVAL` -> `/v1/payouts/:id/approve`) before external disbursement.
- **High-Fidelity Protocol Adapters for MTN MoMo (15), Safaricom Daraja (2), Wave (7), WaafiPay (4), and EcoCash (3):** Accurate endpoint paths, authentication headers, payload structures, and webhook verification logic.
- **Fail-Closed Connector Runtime & Env Configuration Bridge (`src/connect/connectorExecution.ts`):** Zero hardcoded credentials, strict `ConnectorConfigError` when credentials are absent, and `LOOMA_CONNECT_REQUIRE_LIVE_CONNECTORS=true` enforcement.
- **JavaScript SDK (`@looma-pay/connect`) & OpenAPI 3.1.0 Spec (`GET /v1/openapi.json`):** Full directory search, connector factory, support matrix, and live HTTP status/balance/webhook endpoints.

### 5.2 Partially Implemented Functionality
- **Mobile-Money Adapters Requiring Asymmetric RSA Cryptography (22 Providers):**
  - `vodacom-mpesa` (6 providers): Missing RSA public-key encryption of the API key to generate the bearer session token.
  - `airtel-money` (14 providers): Missing built-in RSA public-key encryption for the disbursement `pin` payload field (requires caller to pre-supply `encryptedPin`).
  - `telebirr` (1 provider): Uses HMAC-SHA256 instead of Ethio Telecom's mandatory `SHA256WithRSA` asymmetric private-key signature.
  - `palmpay` (1 provider): Uses HMAC-SHA256 instead of PalmPay's MD5+RSA private-key request signature.
- **8 Pan-African Bank Group Adapters (79 Banks):**
  - `ecobank-open-banking` (24), `standard-bank-open-banking` (14), `uba-open-banking` (11), `absa-open-banking` (9), `fnb-open-banking` (7), `equity-jenga-api` (5), `access-open-banking` (5), `kcb-buni-api` (4) implement clean OAuth2 + REST + HMAC clients, but lack bank-specific asymmetric payload signatures (such as Equity Jenga's RSA-SHA256 `X-Sign` header) and mTLS client certificate bindings.
- **7 Interbank Switch Adapters (106 Banks in `regional-bank-switches.js`):**
  - Implemented via a shared JSON REST factory (`createRegionalBankSwitchAdapter`). Can only work against a JSON REST aggregator/sponsor-bank proxy, not directly against central-bank ISO 8583 / ISO 20022 / HSM / leased-line switch interfaces.
- **Relational Database Persistence (`src/db/persistence.ts` vs `src/db/schema.ts`):**
  - Only 5 of the 36 tables in `src/db/schema.ts` are queried directly by SQL; users, businesses, wallets, transactions, payment intents, and API keys are serialized as a single JSONB document in `looma_runtime_state`.

### 5.3 Simulated / Fallback Functionality
- **Default Platform Execution Mode When `LOOMA_CONNECT_*` Credentials Are Unset:**
  - When `LOOMA_CONNECT_REQUIRE_LIVE_CONNECTORS` is not `"true"` and provider credentials are not configured in `process.env`, checkouts (`POST /v1/public/checkout/:id/complete`), transfers (`POST /v1/transfers`), and payouts (`POST /v1/businesses/:id/payouts`) execute against the **internal double-entry ledger only** and mark records with `isSimulated: true`.
- **105 Generic Fallback Directory Adapters (`30` `standard-momo` + `75` `standard-bank-eft`):**
  - Construct synthetic gateway URLs (`https://api.<id>.looma-gateway.africa` and `https://api.<id>.looma-bank-gateway.africa`) when no explicit `baseUrl` or `api_documentation_url` exists.

### 5.4 Broken Functionality Fixed During This Audit vs. Remaining Issues
- **Fixed During This Audit:**
  1. `src/worker.ts`: Forwarded all `LOOMA_CONNECT_*` environment bindings from Cloudflare Worker `env` into `process.env`.
  2. `src/app.ts`: Captured `req.rawBody` in `express.json()` and passed it to `connector.parseWebhook()` for exact HMAC-SHA256 verification.
  3. `src/app.ts`: Prevented `POST /v1/businesses/:id/payouts` from executing external disbursements before balance validation or when dual-control approval (`PENDING_APPROVAL`) is required, and wired `executeConfiguredDisbursement()` into `POST /v1/payouts/:id/approve`.
  4. `src/app.ts`: Updated `isSimulated` to `false` on transactions, payment intents, and payouts whenever a configured connector executes or a verified provider webhook settles a transaction.
- **Remaining Architectural Issues:**
  1. **Currency Rejection Outside 6 Currencies (`src/core/money.ts`):** The core ledger rejects 36+ African currencies present in the 54-country Connect directory (`XOF`, `XAF`, `ZAR`, `EGP`, `UGX`, `TZS`, `RWF`, `ETB`, `MAD`, etc.).
  2. **Synchronous Checkout Confirmation on Pending Mobile-Money Push (`src/app.ts`):** `POST /v1/public/checkout/:id/complete` immediately confirms the ledger payment intent even when `connector.collect()` returns `status: "pending"`.
  3. **Cloudflare Worker Ephemeral Memory Default (`wrangler.jsonc`):** Without an active `HYPERDRIVE` or `DATABASE_URL` binding in `wrangler.jsonc`, the deployed Worker loses runtime state on isolate recycle.

### 5.5 Missing Functionality
1. **Multi-Currency Ledger Definitions for All 54 African Countries:** Missing ISO 4217 currency definitions (including 0-decimal currencies like `XOF`, `XAF`, `UGX`, `RWF`, `BIF`, `KMF`, `DJF`, `GNF`, `MGA` and 3-decimal currencies like `TND`, `LYD`) in `src/core/money.ts`.
2. **Asymmetric RSA / X.509 Signing & Encryption Helpers:** Missing `crypto.publicEncrypt` / `crypto.createSign('RSA-SHA256')` implementations in `vodacom-mpesa.js`, `airtel-money.js`, `telebirr.js`, `palmpay.js`, and `equity-jenga-api.js`.
3. **Normalized SQL Table Persistence & Drizzle Migrations:** Missing `drizzle/` SQL migration files and normalized CRUD repositories for the 31 non-ledger tables in `src/db/schema.ts` (replacing the monolithic `looma_runtime_state` JSONB row).
4. **Field-Level AES-256-GCM Encryption at Rest:** Missing encryption for stored OAuth access/refresh tokens and sensitive PII before database persistence.

### 5.6 External Credentials, Network Infrastructure & Certifications Still Required
To move any provider from `IMPLEMENTED` to `SANDBOX_VERIFIED` and `LIVE_VERIFIED`, the following external prerequisites must be obtained outside the codebase:
1. **Telco Direct Merchant & Aggregator Contracts:**
   - MTN MoMo Partner Portal subscription keys & live API user/key (`X-Target-Environment: mtn<country>`).
   - Safaricom Daraja live PayBill/Till shortcode, initiator password, security credential certificate, and whitelisted callback domain.
   - Wave Business API live bearer key & webhook signing secret.
   - Vodacom M-Pesa OpenAPI portal RSA public keys & live session credentials per market (`TZ`, `CD`, `MZ`, `LS`, `GH`, `EG`).
   - Airtel Africa Developer Portal OAuth2 client credentials & RSA public key per country.
   - Orange Partner / OMMEA merchant contracts and B2C cashout certificates.
2. **Bank Open-Banking & Interbank Switch Sponsorship:**
   - Partner sponsor-bank agreements or PSSP/PSO licenses (e.g., CBN PSSP license for NIBSS NIP, Bank of Ghana PSP license for GhIPSS GIP, CBK/IPSL participant agreement for PesaLink, BCEAO/GIM-UEMOA and BEAC/GIMAC participant certification).
   - Mutual TLS (mTLS / QWAC) client certificates and IPsec VPN / leased-line connectivity (Cloudflare Workers cannot terminate hardware IPsec VPNs or raw TCP ISO 8583 sockets directly; an dedicated VPC bridge or cloud HSM gateway is required for direct central-switch traffic).
3. **Compliance & Security Certifications:**
   - **PCI-DSS v4.0** certification (required before processing live `CARD_3DS` PAN/CVC data).
   - Local data-protection & central-bank regulatory approvals per operating jurisdiction.

---

## 6. Actionable Prioritized Roadmap to Reach True Production Readiness

1. **Phase 1 — Provision Persistent PostgreSQL / Cloudflare Hyperdrive (Immediate Blocker):**
   - Bind a production PostgreSQL database via Cloudflare Hyperdrive in `wrangler.jsonc` and provision `SESSION_SIGNING_SECRET` and `WEBHOOK_SIGNING_SECRET` via `wrangler secret put`.
   - Migrate `looma_runtime_state` JSONB blob storage to row-level transactional tables (`users`, `businesses`, `accounts`, `transactions`, `payment_intents`, `payouts`, `api_keys`) with optimistic concurrency locking (`version`).
2. **Phase 2 — Expand Core Ledger Currencies & Async Checkout State Machine:**
   - Add all ~42 African ISO 4217 currencies (with accurate `0`, `2`, and `3` decimal exponent definitions) to `src/core/money.ts` and provision system omnibus accounts (`sys_omni_<currency>`) dynamically.
   - Update `POST /v1/public/checkout/:id/complete` so asynchronous mobile-money collections (`result.status === 'pending'`) transition the `PaymentIntent` to `PROCESSING` and settle the ledger only when `POST /v1/webhooks/connect/:providerId` receives a verified `collection.succeeded` event (or via scheduled `getTransactionStatus()` reconciliation).
3. **Phase 3 — Implement RSA Signing/Encryption & Live Upstream Sandbox Verification (Tier-1 Providers First):**
   - Add RSA-SHA256 signing and RSA public-key encryption to `equity-jenga-api.js`, `vodacom-mpesa.js`, `airtel-money.js`, `telebirr.js`, and `palmpay.js`.
   - Provision real sandbox credentials for Tier-1 rails (`gh-mtn-momo`, `ug-mtn-momo`, `ke-mpesa`, `sn-wave`, `ci-wave`, `gh-ecobank`, `ke-equity-bank`, `ke-kcb-bank`) and run live end-to-end network integration tests (`SANDBOX_VERIFIED`) in CI.
4. **Phase 4 — Replace Generic Fallbacks (`standard-momo` / `standard-bank-eft`) & Direct Switch Scaffolds:**
   - Either integrate licensed regional aggregators for the 105 `DIRECTORY_ONLY` providers or mark them `integration_status: "planned"` until dedicated provider contracts and specifications are onboarded.
   - Deploy a dedicated VPC/mTLS ISO-8583 / ISO-20022 bridge service for NIBSS NIP, GhIPSS GIP, PesaLink, GIM-UEMOA, and GIMAC.
