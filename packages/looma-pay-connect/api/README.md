# Looma Pay Connect — Directory API

Read-only REST API for discovering African banks and country-specific mobile-money providers across all 54 African countries.

## Running the API

From the repository root:

```bash
npm install
npm run dev
```

The server listens on `http://0.0.0.0:3000`. Optionally set `BRANDFETCH_CLIENT_ID` in your server environment to include Brandfetch `logo_url` fields on bank records (never commit credentials to the repository).

---

## Endpoints

### Discovery & Countries

| Method & Path | Description |
| --- | --- |
| `GET /health` | Health status and supported country count |
| `GET /countries` | Lists all 54 African countries with bank and mobile-money availability, counts, currencies, and provider IDs |
| `GET /countries/:code` | Full country summary including `metadata`, `banks`, and `mobile_money_providers` |
| `GET /connectors` | Credential-free metadata listing reusable connector adapters and supported protocols (`?country=`, `?protocol=`) |

### Mobile-Money Directory & Phone Resolution

| Method & Path | Description |
| --- | --- |
| `GET /countries/:code/mobile-money` | Country-specific mobile-money provider directory |
| `GET /countries/:code/mobile-money/resolve?phone=...` | Resolve likely provider(s) for a national or E.164 phone number within a country |
| `GET /countries/:code/mobile-money/:providerId` | Fetch a single mobile-money provider by its country-prefixed ID |
| `GET /mobile-money/resolve?phone=...` | Auto-detect African country from E.164 calling code and resolve likely provider(s) |

**Query parameters for `GET /countries/:code/mobile-money`:**

- `category` — Filter by `mobile_money`, `digital_wallet`, `telecom_wallet`, `bank_wallet`, or `payment_service`
- `integration_status` — Filter by `directory_only`, `api_available`, `connector_built`, `sandbox_verified`, `production_verified`, `inactive`, or `deprecated`
- `verified_only=true` — Return only providers with `verified` or `high` confidence
- `search` — Case-insensitive filter across `id`, `name`, `brand`, and `operator`

### Banks & Brands (Preserved + Country-Scoped)

| Method & Path | Description |
| --- | --- |
| `GET /countries/:code/banks` | Country-specific bank directory (`?search=` and `?type=` supported) |
| `GET /banks?country=NG` | Legacy bank query endpoint (preserved) |
| `GET /banks/:code?country=NG` | Legacy single bank lookup by code, slug, or alias (preserved) |
| `GET /brands` | Shared bank brand registry with optional Brandfetch `logo_url` |

---

## Examples

### Ghana (`GH`)

```bash
curl "http://localhost:3000/countries/GH/mobile-money"
curl "http://localhost:3000/countries/GH/mobile-money?category=mobile_money"
curl "http://localhost:3000/countries/GH/mobile-money?integration_status=connector_built"
curl "http://localhost:3000/countries/GH/mobile-money/gh-mtn-momo"
curl "http://localhost:3000/connectors?country=GH"
```

### Nigeria (`NG`)

```bash
curl "http://localhost:3000/countries/NG/mobile-money"
curl "http://localhost:3000/countries/NG/mobile-money/ng-smartcash"
curl "http://localhost:3000/countries/NG/banks"
```

### Kenya (`KE`)

```bash
curl "http://localhost:3000/countries/KE/mobile-money"
curl "http://localhost:3000/countries/KE/mobile-money/ke-mpesa"
```

### Tanzania (`TZ`)

```bash
curl "http://localhost:3000/countries/TZ/mobile-money"
curl "http://localhost:3000/countries/TZ/mobile-money/tz-mpesa"
```

### Country with no verified providers (`ER`, `CV`, `GQ`, `ST`)

```bash
curl "http://localhost:3000/countries/ER/mobile-money"
```

Returns HTTP `200` with `"mobile_money_available": false`, `"research_status": "requires_further_research"`, and `"providers": []`.

### Phone-Prefix Resolution

```bash
curl "http://localhost:3000/mobile-money/resolve?phone=%2B233241234567"
curl "http://localhost:3000/countries/KE/mobile-money/resolve?phone=0712345678"
```

### Error Handling

- `400 Bad Request` — Invalid ISO country code format, invalid `providerId`, invalid `category`, invalid `integration_status`, invalid `phone`, or country/calling-code mismatch
- `404 Not Found` — Country not in the 54-country African directory, or `providerId` not found in the specified country
