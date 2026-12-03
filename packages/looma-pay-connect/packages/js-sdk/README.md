# Looma Pay Connect — JavaScript SDK

JavaScript SDK with TypeScript declarations for consuming the 54-country African Bank and Mobile-Money provider directory.

## Usage

```js
import {
  getSupportedCountries,
  getCountryMetadata,
  getBanks,
  getBanksByCountry,
  getBanksByCountryWithLogos,
  getBrands,
  getMobileMoney,
  getMobileMoneyProvider,
  getMobileMoneyProviders,
  resolveMobileMoneyByPhone,
  createConnectorRegistry,
} from "africa-bank-data-js-sdk";

// 1. Discover all 54 African countries (including E.164 calling_code)
const countries = getSupportedCountries();

// 2. Bank directory (all 54 African countries)
const ngBanks = getBanks("NG");
const tzBanks = getBanksByCountry("TZ");
const keBanksWithLogos = getBanksByCountryWithLogos("KE");
const brands = getBrands();

// 3. Mobile-money directory
const ghDir = getMobileMoney("GH");
const tzDir = getMobileMoney("TZ");

// 4. Lookup a single provider by country and ID
const mpesaKe = getMobileMoneyProvider("KE", "ke-mpesa");
const mtnNg = getMobileMoneyProvider("NG", "ng-mtn-momo");

// 5. Resolve mobile-money provider from MSISDN prefix (34 countries)
const ghMatch = resolveMobileMoneyByPhone("+233241234567");
const ciMatch = resolveMobileMoneyByPhone("+2250712345678");
const keMatch = resolveMobileMoneyByPhone("0712345678", "KE");

// 6. Query mobile-money providers across countries with filters
const apiAvailable = getMobileMoneyProviders({
  integration_status: "api_available",
});

const ghPaymentServices = getMobileMoneyProviders({
  country: "GH",
  category: "payment_service",
});
```

## Connector Contract (Credential-Free)

Looma Pay Connect is strictly credential-free. This SDK exports the `MobileMoneyConnector` TypeScript interface (`collect`, `disburse`, `getTransactionStatus`, `parseWebhook`, optional `getBalance`/`refund`), `ConnectorNotImplementedError`, `ConnectorUnsupportedOperationError`, and `createConnectorRegistry()` (`africa-bank-data-js-sdk/connector`).

Reusable protocol adapters implementing this contract live in [`packages/connectors`](../connectors/README.md) (`looma-pay-connect-connectors`), while **Looma Pay** supplies merchant credentials at runtime, authorizes requests, verifies transactions/webhooks, and maintains ledgers.

See [`docs/LOGOS.md`](../../docs/LOGOS.md) and [`docs/DATA-SCHEMA.md`](../../docs/DATA-SCHEMA.md) for logo and schema details.
