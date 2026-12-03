# Looma Pay Connect — Reusable Connector Adapters

Credential-free, provider-specific African mobile-money connector adapters implementing the standardized `MobileMoneyConnector` contract (`collect`, `disburse`, `getTransactionStatus`, `parseWebhook`, and `getBalance` where supported).

## Architectural Boundary

- **Looma Pay Connect (`looma-pay-connect-connectors`):** Defines pure protocol adapters and metadata discovery. Reads **zero** `process.env` variables, stores **zero** merchant credentials, executes **zero** autonomous transactions, and maintains **zero** ledgers.
- **Looma Pay (Caller Application):** Securely stores merchant credentials, instantiates adapters via `createConnector(providerId, { environment, credentials })`, authorizes payouts/collections, verifies transaction statuses/webhooks, and updates wallets/ledgers.

## Supported Protocols

| Protocol Key | Official Documentation | Supported Operations |
| --- | --- | --- |
| `mtn-momo` | `https://momodeveloper.mtn.com` | `collect`, `disburse`, `balance_inquiry`, `transaction_status`, `parseWebhook` |
| `safaricom-daraja` | `https://developer.safaricom.co.ke` | `collect` (STK Push), `disburse` (B2C), `transaction_status`, `parseWebhook` |
| `airtel-money` | `https://developers.airtel.africa` | `collect`, `disburse`, `transaction_status`, `parseWebhook` |
| `wave` | `https://docs.wave.com` | `collect` (Checkout), `disburse` (Payout), `balance_inquiry`, `transaction_status`, `parseWebhook` (`Wave-Signature`) |
| `orange-money` | `https://developer.orange.com` | `collect` (WebPay), `transaction_status`, `parseWebhook` (`disburse` throws `ConnectorUnsupportedOperationError`) |

Adapters bind dynamically to country-specific directory records via `api_documentation_url` in `data/<COUNTRY_CODE>/mobile-money.json`.

## Usage in Looma Pay

```js
import { createConnector } from "looma-pay-connect-connectors";
import { createConnectorRegistry } from "africa-bank-data-js-sdk";

const ghMtn = createConnector("gh-mtn-momo", {
  environment: "production",
  credentials: {
    targetEnvironment: "mtnghana",
    subscriptionKey: vault.get("GH_MTN_COLLECTION_SUB_KEY"),
    apiUser: vault.get("GH_MTN_COLLECTION_USER"),
    apiKey: vault.get("GH_MTN_COLLECTION_KEY"),
    disbursementSubscriptionKey: vault.get("GH_MTN_DISBURSE_SUB_KEY"),
    disbursementApiUser: vault.get("GH_MTN_DISBURSE_USER"),
    disbursementApiKey: vault.get("GH_MTN_DISBURSE_KEY"),
  },
});

const registry = createConnectorRegistry();
registry.register(ghMtn);

const payment = await ghMtn.collect({
  referenceId: "order-1001",
  amount: 50,
  currency: "GHS",
  payerPhoneNumber: "+233241234567",
  callbackUrl: "https://api.loomapay.example/webhooks/mtn",
});
```
