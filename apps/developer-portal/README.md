# LOOMA PAY — Separate Developer Portal Project (`@looma-pay/developer-portal`)

Standalone developer infrastructure portal for external platforms, merchants, and Looma ecosystem engineers integrating with the Looma Pay `/v1/*` REST API.

## Routes & Capabilities

- `/developers` — Developer Sandbox Overview & Integration Health
- `/developers/apps` — Application Registration & OAuth/API Client Management
- `/developers/api-keys` — Scoped Sandbox API Key Generation (`lp_test_gh_*`, one-time raw secret reveal, key rotation)
- `/developers/webhooks` — Webhook Endpoint Registration & `X-Looma-Pay-Signature` HMAC-SHA256 Verification Guide
- `/developers/events` — Transactional Outbox Event Stream & Signed Delivery Payloads
- `/developers/documentation` — Interactive OpenAPI 3.1.0 Specification & Endpoint Reference
- `/developers/usage` — API Request Telemetry, Idempotency Hit Rate & Webhook Latency Analytics
