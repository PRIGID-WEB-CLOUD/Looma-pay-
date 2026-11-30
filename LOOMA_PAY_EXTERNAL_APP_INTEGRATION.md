# Looma Pay — External Application Integration Specification

Give this file to the **other application** (e.g., Looma Commerce / external storefront or marketplace) so it can integrate with Looma Pay for payments, refunds, webhooks, and OAuth 2.0 Merchant Connect.

---

## 1. Provider Details & Environment Variables (For the Other App)

Configure these environment variables in the **other app**:

```env
LOOMA_PAY_PROVIDER_NAME=Looma Pay
LOOMA_PAY_BASE_URL=https://ais-pre-2eana3lytc2yudiovnhtlv-540226534213.europe-west2.run.app
LOOMA_PAY_DEV_BASE_URL=https://ais-dev-2eana3lytc2yudiovnhtlv-540226534213.europe-west2.run.app

# Generated inside Looma Pay -> Business -> API Keys
LOOMA_PAY_SECRET_KEY=lp_sec_test_REPLACE_WITH_SECRET_KEY
LOOMA_PAY_PUBLISHABLE_KEY=lp_pub_test_REPLACE_WITH_PUBLISHABLE_KEY
LOOMA_PAY_OAUTH_CLIENT_ID=ca_live_REPLACE_WITH_OAUTH_CLIENT_ID

# Generated inside Looma Pay -> Business -> Checkout Integration -> Webhooks
LOOMA_PAY_WEBHOOK_SECRET=whsec_REPLACE_WITH_WEBHOOK_SECRET
```

---

## 2. Authentication Headers Used by the Other App

- **Platform / Merchant Secret Key Header** (required on all backend API calls):
  ```http
  Authorization: Bearer <LOOMA_PAY_SECRET_KEY>
  ```
  *(Alternative header also accepted: `X-Looma-Secret-Key: <LOOMA_PAY_SECRET_KEY>`)*

- **Connected Merchant Header** (optional — include when routing a payment, verification, refund, or profile lookup on behalf of a merchant connected via OAuth 2.0):
  ```http
  Looma-Account: lp_acct_<CONNECTED_MERCHANT_ID>
  ```
  *(Alternative header also accepted: `X-Looma-Account: lp_acct_<CONNECTED_MERCHANT_ID>`)*

---

## 3. Payment Gateway Endpoints (Called by the Other App)

### A. Initialize Hosted Payment
- **Endpoint**: `POST {LOOMA_PAY_BASE_URL}/api/payments/initialize`
- **Headers**:
  - `Authorization: Bearer <LOOMA_PAY_SECRET_KEY>`
  - `Content-Type: application/json`
  - `Looma-Account: <looma_merchant_id>` *(optional, for OAuth connected merchants)*
- **Request Body**:
  ```json
  {
    "amount": 32000,
    "currency": "USD",
    "reference": "ORDER-2026-9042",
    "email": "customer@example.com",
    "callbackUrl": "https://your-other-app.com/payments/callback",
    "cancelUrl": "https://your-other-app.com/cart",
    "description": "Order #9042",
    "metadata": {
      "orderId": "ord_9042",
      "customerId": "cust_101"
    }
  }
  ```
  *(Note: `amount` is integer minor units, e.g. `32000` = `$320.00`. Alternatively pass `"amountDecimal": "320.00"`.)*
- **Response (`201 Created`)**:
  ```json
  {
    "status": true,
    "reference": "ORDER-2026-9042",
    "checkoutUrl": "https://ais-pre-2eana3lytc2yudiovnhtlv-540226534213.europe-west2.run.app/checkout/ORDER-2026-9042",
    "authorizationUrl": "https://ais-pre-2eana3lytc2yudiovnhtlv-540226534213.europe-west2.run.app/checkout/ORDER-2026-9042",
    "checkoutPath": "/checkout/ORDER-2026-9042",
    "sessionId": "pi_...",
    "amount": 32000,
    "amountMinor": "32000",
    "formattedAmount": "$320.00",
    "currency": "USD",
    "callbackUrl": "https://your-other-app.com/payments/callback?reference=ORDER-2026-9042",
    "expiresAt": "2026-11-30T22:00:00.000Z"
  }
  ```
- **Buyer Redirect**:
  Redirect the customer to `checkoutUrl`. Once payment is completed on `/checkout/:reference`, Looma Pay redirects the buyer back to `callbackUrl?reference=ORDER-2026-9042`.

---

### B. Verify Payment Status
- **Endpoint**: `GET {LOOMA_PAY_BASE_URL}/api/payments/verify/:reference`
- **Headers**:
  - `Authorization: Bearer <LOOMA_PAY_SECRET_KEY>`
  - `Looma-Account: <looma_merchant_id>` *(optional)*
- **Response (`200 OK`)**:
  ```json
  {
    "verified": true,
    "reference": "ORDER-2026-9042",
    "status": "paid",
    "paid": true,
    "amount": 32000,
    "amountMinor": "32000",
    "formattedAmount": "$320.00",
    "currency": "USD",
    "transactionId": "tx_4e19a8c3102f",
    "paymentIntentId": "pi_...",
    "paymentMethod": "CARD_3DS",
    "email": "customer@example.com",
    "metadata": {
      "orderId": "ord_9042",
      "customerId": "cust_101"
    },
    "paidAt": "2026-11-30T21:05:12.000Z",
    "createdAt": "2026-11-30T21:00:00.000Z"
  }
  ```
  *(`status` enum: `"paid"` | `"pending"` | `"failed"` | `"refunded"`)*

---

### C. Refund Settled Payment
- **Endpoint**: `POST {LOOMA_PAY_BASE_URL}/api/payments/refund`
- **Headers**:
  - `Authorization: Bearer <LOOMA_PAY_SECRET_KEY>`
  - `Content-Type: application/json`
  - `Looma-Account: <looma_merchant_id>` *(optional)*
- **Request Body**:
  ```json
  {
    "reference": "ORDER-2026-9042",
    "reason": "Customer requested order cancellation"
  }
  ```
  *(Accepts either `"reference"` or `"transactionId"`)*
- **Response (`201 Created`)**:
  ```json
  {
    "refunded": true,
    "status": "refunded",
    "reference": "ORDER-2026-9042",
    "transactionId": "tx_4e19a8c3102f",
    "refundTransactionId": "tx_rev_91c2a0f41b",
    "refundReference": "REF-...",
    "amount": 32000,
    "amountMinor": "32000",
    "formattedAmount": "$320.00",
    "currency": "USD",
    "reason": "Customer requested order cancellation",
    "refundedAt": "2026-11-30T21:10:00.000Z"
  }
  ```

---

## 4. Webhook Payload & Signature Verification (Implemented by the Other App)

Looma Pay sends an HTTP `POST` with `Content-Type: application/json` to the webhook URL registered in Looma Pay.

### Outbound Webhook Headers Sent by Looma Pay
- `X-Looma-Event`: `payment.succeeded` | `payment.refunded` | `payment.failed` | `payment.created`
- `X-Looma-Timestamp`: `<unix_seconds>`
- `X-Looma-Signature`: `t=<unix_seconds>,v1=<hmac_sha256_hex(timestamp + "." + rawBody, LOOMA_PAY_WEBHOOK_SECRET)>`
- `X-Looma-Signature-256`: `<hmac_sha256_hex(rawBody, LOOMA_PAY_WEBHOOK_SECRET)>`
- `X-Webhook-Signature`: `<hmac_sha256_hex(rawBody, LOOMA_PAY_WEBHOOK_SECRET)>`

### Signature Verification Snippet (Node.js / TypeScript)
```ts
import crypto from 'crypto';

export function verifyLoomaWebhook(rawBody: string, signatureHeader: string, secret: string): boolean {
  // Option A: Verify raw-body HMAC-SHA256 from X-Looma-Signature-256 or X-Webhook-Signature
  if (!signatureHeader.includes('v1=')) {
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(signatureHeader.trim(), 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  // Option B: Verify timestamped X-Looma-Signature (t=...,v1=...)
  const parts = signatureHeader.split(',');
  const timestamp = parts.find((p) => p.startsWith('t='))?.slice(2);
  const v1 = parts.find((p) => p.startsWith('v1='))?.slice(3);
  if (!timestamp || !v1) return false;

  const expected = crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(v1, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
```

### Webhook Payload Format
```json
{
  "id": "evt_8a4b21c903f1d2e4",
  "object": "event",
  "api_version": "2026-11-01",
  "created": 1796046300,
  "event": "payment.succeeded",
  "type": "payment.succeeded",
  "livemode": false,
  "simulated": true,
  "data": {
    "reference": "ORDER-2026-9042",
    "status": "paid",
    "amount": 32000,
    "amountMinor": "32000",
    "amount_minor": "32000",
    "currency": "USD",
    "transactionId": "tx_4e19a8c3102f",
    "paymentIntentId": "pi_...",
    "paymentMethod": "CARD_3DS",
    "email": "customer@example.com",
    "metadata": {
      "orderId": "ord_9042"
    },
    "paidAt": "2026-11-30T21:05:12.000Z"
  }
}
```

---

## 5. OAuth 2.0 Connect Flow for Merchants (Implemented by the Other App)

### Step 1: Redirect Merchant to Authorize (`GET /oauth/authorize`)
```text
{LOOMA_PAY_BASE_URL}/oauth/authorize?response_type=code&client_id={LOOMA_PAY_OAUTH_CLIENT_ID}&redirect_uri=https://your-other-app.com/oauth/callback&scope=read_write%20payments:write%20payments:read%20refunds:write%20account:read&state={CSRF_STATE}
```
*(Optional PKCE parameters `code_challenge` and `code_challenge_method=S256` are supported.)*

When the merchant clicks **Approve**, Looma Pay redirects back to:
```text
https://your-other-app.com/oauth/callback?code=ac_live_...&state={CSRF_STATE}
```

### Step 2: Exchange Authorization Code (`POST /oauth/token`)
- **Endpoint**: `POST {LOOMA_PAY_BASE_URL}/oauth/token`
- **Headers**:
  - `Authorization: Bearer <LOOMA_PAY_SECRET_KEY>`
  - `Content-Type: application/json`
- **Request Body**:
  ```json
  {
    "grant_type": "authorization_code",
    "client_id": "ca_live_...",
    "code": "ac_live_...",
    "redirect_uri": "https://your-other-app.com/oauth/callback"
  }
  ```
- **Response (`200 OK`)**:
  ```json
  {
    "connected": true,
    "token_type": "bearer",
    "scope": "read_write payments:write payments:read refunds:write account:read",
    "looma_merchant_id": "lp_acct_0a3e3936ee5a86",
    "looma_business_id": "biz_a51b4826e9",
    "connected_at": "2026-11-30T21:12:00.000Z",
    "account": {
      "id": "lp_acct_0a3e3936ee5a86",
      "business_id": "biz_a51b4826e9",
      "display_name": "Prigid",
      "default_currency": "USD",
      "country_code": "US",
      "kyb_status": "VERIFIED",
      "charges_enabled": true,
      "payouts_enabled": true
    }
  }
  ```
Save `looma_merchant_id` (`lp_acct_...`) against the merchant record in the other app's database and pass it in the `Looma-Account` header when initializing, verifying, or refunding payments for that merchant.

### Step 3: Fetch Connected Merchant Account (`GET /api/connect/account`)
- **Endpoint**: `GET {LOOMA_PAY_BASE_URL}/api/connect/account`
- **Headers**:
  - `Authorization: Bearer <LOOMA_PAY_SECRET_KEY>`
  - `Looma-Account: lp_acct_0a3e3936ee5a86`

### Step 4: Disconnect Merchant (`POST /oauth/deauthorize`)
- **Endpoint**: `POST {LOOMA_PAY_BASE_URL}/oauth/deauthorize`
- **Headers**:
  - `Authorization: Bearer <LOOMA_PAY_SECRET_KEY>`
  - `Content-Type: application/json`
- **Request Body**:
  ```json
  {
    "client_id": "ca_live_...",
    "looma_user_id": "lp_acct_0a3e3936ee5a86"
  }
  ```
