# Looma Pay Connect — Pan-African Bank & Mobile Money Directory

[![MIT License](https://img.shields.io/badge/license-MIT-green.svg)](#license)
[![Contributions Welcome](https://img.shields.io/badge/contributions-welcome-brightgreen.svg)](#contributing)
[![Open Source](https://img.shields.io/badge/open%20source-yes-orange.svg)](#)

> **Open 54-country African bank and mobile-money provider directory and reusable credential-free connector library.**

Extended from [Africa Bank Data](https://github.com/stephendache/africa-bank-data), Looma Pay Connect preserves the country-folder bank directory architecture while providing verified **bank datasets across all 54 African countries**, **country-specific mobile-money provider records across all 54 African countries**, **data-driven phone-prefix routing**, and **reusable provider connector adapters**.

**Architecture Boundary:** Looma Pay Connect is strictly a **credential-free financial directory and reusable connector adapter library**. **Looma Pay** securely stores all payment-provider credentials, injects them into adapters at runtime, authorizes transactions, verifies outcomes, and manages wallet/ledger updates. Looma Pay Connect never stores credentials, executes autonomous transactions, manages wallets, or maintains a ledger.

---

## How the 54-Country Directory Works

Every African country is represented by its ISO 3166-1 alpha-2 folder under `data/`:

```text
data/
├── index.json                  # Discovery entry point for all 54 African countries
├── brands.json                 # Shared bank brand domains for Brandfetch logos
├── GH/
│   ├── banks.json              # Bank records (preserved for existing bank countries)
│   ├── mobile-money.json       # Country-specific mobile-money & wallet providers
│   └── metadata.json           # Country currencies, central bank & availability summary
├── KE/
│   ├── banks.json
│   ├── mobile-money.json
│   └── metadata.json
├── NG/
│   ├── banks.json
│   ├── mobile-money.json
│   └── metadata.json
├── TZ/
│   ├── banks.json              # Verified bank records (all 54 African countries)
│   ├── mobile-money.json
│   └── metadata.json
└── ... (all 54 African countries)

packages/
├── js-sdk/                     # Credential-free directory, phone-prefix routing & connector contract SDK
└── connectors/                 # Reusable, credential-free provider adapters (MTN MoMo, Daraja, Airtel, Wave, Orange)

schema/
├── bank.schema.json
├── banks-file.schema.json
├── mobile-money.schema.json
└── metadata.schema.json
```

### Discovery via `data/index.json`

`data/index.json` is synchronized directly from the 54 country directories via `npm run sync-index` and exposes:

- All 54 ISO 3166-1 alpha-2 country codes, official names, and ITU-T E.164 `calling_code` (e.g. `+233`, `+254`, `+234`, `+225`)
- Primary `currency` and full `currencies` array (supporting multi-currency economies such as Zimbabwe `["ZWG", "USD"]`, DR Congo `["CDF", "USD"]`, Liberia `["LRD", "USD"]`, and Somalia `["SOS", "USD"]`)
- Bank availability (`banks_available`, `bank_count`) across all **54 African countries**
- Mobile-money availability (`mobile_money_available`, `mobile_money_provider_count`, `verified_mobile_money_provider_count`, `mobile_money_research_status`) and verified `msisdn_prefixes` across **34 countries**
- Country-specific provider IDs (`mobile_money_providers`)

The same brand operating in multiple countries always receives separate country-specific records with country-prefixed IDs (for example: `gh-mtn-momo`, `ng-mtn-momo`, `ug-mtn-momo`, `ke-mpesa`, `tz-mpesa`).

---

## Provider Categories & Integration Status

### Provider Categories

Not every wallet is telecom mobile money. Every provider record specifies one of five controlled categories:

- `mobile_money` — Telecom-operated mobile money (e.g., MTN MoMo, M-Pesa, Airtel Money, Telecel Cash, Mixx by Yas)
- `digital_wallet` — Independent or fintech mobile wallet (e.g., Wave, Wizall Money, PalmPay, Waafi)
- `telecom_wallet` — Ancillary telecom wallet product
- `bank_wallet` — Commercial bank, postal, or Payment Service Bank mobile wallet (e.g., SmartCash PSB, Bankily, D17, BaridiMob, Poso Money)
- `payment_service` — Licensed EMI / remittance-to-wallet payment provider (e.g., Zeepay)

### Integration Status Lifecycle

| Status | Meaning |
| --- | --- |
| `directory_only` | Provider is cataloged in the directory; no verified public API portal yet |
| `api_available` | Official public API documentation URL has been verified |
| `connector_built` | A separate provider connector implementation exists |
| `sandbox_verified` | Connector verified against official provider sandbox credentials |
| `production_verified` | Connector verified in live production with merchant approval |
| `inactive` | Service temporarily inactive or suspended |
| `deprecated` | Service retired or replaced (e.g., rebranded) |

Never mark a provider as `production_verified` merely because its website or developer portal exists.

---

## Quick Start

### Validate the 54-country dataset

```bash
npm run validate
```

### Run automated tests

```bash
npm test
```

### Start the Directory API (port 3000)

```bash
npm run dev
```

---

## API Usage Examples

See [`api/README.md`](./api/README.md) for the complete endpoint reference.

### List all 54 countries

```bash
curl "http://localhost:3000/countries"
```

### Ghana (`GH`)

```bash
# All Ghana mobile-money providers
curl "http://localhost:3000/countries/GH/mobile-money"

# Filter Ghana providers with built connector adapters
curl "http://localhost:3000/countries/GH/mobile-money?integration_status=connector_built"

# Discover credential-free connector metadata across protocols
curl "http://localhost:3000/connectors?country=KE"

# Filter Ghana payment services
curl "http://localhost:3000/countries/GH/mobile-money?category=payment_service"

# Fetch MTN MoMo Ghana specifically
curl "http://localhost:3000/countries/GH/mobile-money/gh-mtn-momo"

# Fetch Ghana banks
curl "http://localhost:3000/countries/GH/banks"
```

### Nigeria (`NG`)

```bash
curl "http://localhost:3000/countries/NG/mobile-money"
curl "http://localhost:3000/countries/NG/mobile-money/ng-mtn-momo"
curl "http://localhost:3000/countries/NG/banks"
```

### Kenya (`KE`)

```bash
curl "http://localhost:3000/countries/KE/mobile-money"
curl "http://localhost:3000/countries/KE/mobile-money/ke-mpesa"
curl "http://localhost:3000/countries/KE/banks"
```

### Tanzania (`TZ`)

```bash
curl "http://localhost:3000/countries/TZ/mobile-money"
curl "http://localhost:3000/countries/TZ/mobile-money?integration_status=api_available"
curl "http://localhost:3000/countries/TZ/mobile-money/tz-mixx-by-yas"
curl "http://localhost:3000/countries/TZ/banks"
```

### Phone-Prefix Resolution

```bash
# Auto-detect country and provider from international E.164 phone number
curl "http://localhost:3000/mobile-money/resolve?phone=%2B233241234567"

# Resolve national format within a specific country
curl "http://localhost:3000/countries/KE/mobile-money/resolve?phone=0712345678"
```

---

## JavaScript SDK Usage

```js
import {
  getSupportedCountries,
  getBanks,
  getBanksByCountry,
  getMobileMoney,
  getMobileMoneyProvider,
  getMobileMoneyProviders,
  resolveMobileMoneyByPhone,
} from "./packages/js-sdk/src/index.js";

// All 54 African countries with discovery flags & calling_code
const countries = getSupportedCountries();

// Existing bank lookup (all 54 African countries)
const ngBanks = getBanks("NG");
const tzBanks = getBanksByCountry("TZ");

// Country mobile-money directory & phone-prefix resolution
const ghMobileMoney = getMobileMoney("GH");
const resolved = resolveMobileMoneyByPhone("+233241234567");

// Single provider lookup
const keMpesa = getMobileMoneyProvider("KE", "ke-mpesa");

// Cross-country or filtered queries
const apiReadyProviders = getMobileMoneyProviders({
  integration_status: "api_available",
});

const ngDigitalWallets = getMobileMoneyProviders({
  country: "NG",
  category: "digital_wallet",
});
```

See [`packages/js-sdk/README.md`](./packages/js-sdk/README.md) for full SDK documentation.

---

## Adding, Updating, and Verifying Providers

### Adding a country-specific provider

1. Open `data/<COUNTRY_CODE>/mobile-money.json` (e.g., `data/TZ/mobile-money.json`).
2. Add a provider entry conforming to `schema/mobile-money.schema.json` using a globally unique country-prefixed `id` (e.g., `tz-provider-slug`).
3. Keep `api_documentation_url: null` and `integration_status: "directory_only"` unless an official public developer portal is verified.
4. Keep unverified `capabilities` values as `null` and `supported_operations` as `[]`.
5. Update `data/<COUNTRY_CODE>/metadata.json` and run:

```bash
npm run sync-index
npm run validate
npm test
```

### Updating provider information

When a provider rebrands (e.g., Vodafone Cash Ghana → Telecel Cash, Tigo Pesa Tanzania → Mixx by Yas) or publishes an official developer portal:

1. Update the provider object in `data/<COUNTRY_CODE>/mobile-money.json`.
2. Record the authoritative verification URL and current `YYYY-MM-DD` date in `verification`.
3. Add rebrand context in `notes` when helpful.
4. Run `npm run sync-index && npm run validate && npm test`.

### Verification Standards

Verify providers strictly using authoritative sources in this priority order:

1. Official provider websites
2. Central banks and national financial regulators
3. Official telecommunications regulator publications
4. GSMA State of the Industry reports
5. Official provider API documentation
6. Reputable payment infrastructure coverage directories

Never fabricate API documentation URLs, sandbox credentials, or supported operations.

---

## How Looma Pay Integrates with Looma Pay Connect

Looma Pay Connect and Looma Pay follow a strict separation of responsibilities:

- **Looma Pay Connect (this repository):** Credential-free, publicly accessible financial directory and standardized protocol connector adapters (`packages/connectors`) covering `collect`, `disburse`, `getTransactionStatus`, `parseWebhook`, and `getBalance`.
- **Looma Pay (separate application):** Securely manages all payment-provider API credentials, injects them into adapters at runtime, authorizes transactions, verifies transaction/webhook outcomes, and maintains wallet and ledger state.

```ts
import { resolveMobileMoneyByPhone, createConnectorRegistry } from "africa-bank-data-js-sdk";
import { createConnector } from "looma-pay-connect-connectors";

// 1. Discover provider metadata from the public directory
const resolution = resolveMobileMoneyByPhone("+254712345678");
const provider = resolution.matches[0];

// 2. Inside Looma Pay's secure backend, instantiate the connector with vault-managed credentials
const registry = createConnectorRegistry();
if (provider?.integration_status === "connector_built") {
  registry.register(
    createConnector(provider.id, {
      environment: "production",
      credentials: loomapayVault.getProviderCredentials(provider.id),
    })
  );
}
```

Never commit payment-provider credentials, wallet state, or ledger logic to Looma Pay Connect.

---

## Schema & Logos Documentation

- Full data schema reference: [`docs/DATA-SCHEMA.md`](./docs/DATA-SCHEMA.md)
- Bank logo resolution (Brandfetch): [`docs/LOGOS.md`](./docs/LOGOS.md)
- Contributor guide: [`CONTRIBUTING.md`](./CONTRIBUTING.md)

## License

MIT
