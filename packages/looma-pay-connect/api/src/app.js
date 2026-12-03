import express from "express";
import {
  MOBILE_MONEY_CATEGORIES,
  INTEGRATION_STATUSES,
  getSupportedCountries,
  getCountryMetadata,
  hasBanksDataset,
  getBanksByCountryWithLogos,
  getAllBrands,
  getMobileMoney,
  getMobileMoneyProvider,
  getMobileMoneyProviders,
  resolveMobileMoneyByPhone,
  buildBrandfetchLogoUrl,
} from "../../packages/js-sdk/src/index.js";
import {
  getConnectorProtocolDefinitions,
  listAvailableConnectorAdapters,
} from "../../packages/connectors/src/index.js";

function handleSdkError(res, err) {
  if (
    err?.code === "INVALID_COUNTRY_CODE" ||
    err?.code === "INVALID_PROVIDER_ID" ||
    err?.code === "INVALID_CATEGORY" ||
    err?.code === "INVALID_INTEGRATION_STATUS" ||
    err?.code === "INVALID_PHONE_NUMBER" ||
    err?.code === "COUNTRY_PHONE_MISMATCH"
  ) {
    return res.status(400).json({ error: err.message, code: err.code });
  }
  if (err?.code === "COUNTRY_NOT_FOUND") {
    return res.status(404).json({ error: err.message, code: err.code });
  }
  return res.status(500).json({ error: "Internal server error" });
}

function validateCountryParam(rawCode) {
  const code = String(rawCode || "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) {
    const err = new Error(`Invalid country code '${rawCode}'. Expected ISO 3166-1 alpha-2 format.`);
    err.code = "INVALID_COUNTRY_CODE";
    throw err;
  }
  const supported = getSupportedCountries();
  const entry = supported.find((c) => c.code === code);
  if (!entry) {
    const err = new Error(`Country '${code}' is not supported.`);
    err.code = "COUNTRY_NOT_FOUND";
    throw err;
  }
  return entry;
}

export function createApp({ port = 3000 } = {}) {
  const app = express();
  const clientId = process.env.BRANDFETCH_CLIENT_ID ?? null;

  app.disable("x-powered-by");

  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    if (req.method === "OPTIONS") {
      return res.sendStatus(204);
    }
    next();
  });

  // Health check
  app.get("/health", (_req, res) => {
    const countries = getSupportedCountries();
    res.json({
      status: "healthy",
      service: "looma-pay-connect-directory-api",
      countries_supported: countries.length,
      port,
      timestamp: new Date().toISOString(),
    });
  });

  // List all 54 supported countries with bank & mobile-money discovery metadata
  app.get("/countries", (_req, res) => {
    try {
      const indexEntries = getSupportedCountries();
      const countries = indexEntries.map((entry) => {
        const meta = getCountryMetadata(entry.code);
        return {
          code: entry.code,
          name: entry.name,
          calling_code: entry.calling_code ?? meta.calling_code ?? null,
          currency: entry.currency,
          currencies: entry.currencies,
          central_bank: meta.central_bank,
          last_updated: meta.last_updated,
          banks_available: entry.banks_available,
          bank_count: entry.bank_count,
          mobile_money_available: entry.mobile_money_available,
          mobile_money_provider_count: entry.mobile_money_provider_count,
          verified_mobile_money_provider_count: entry.verified_mobile_money_provider_count,
          mobile_money_research_status: entry.mobile_money_research_status,
          mobile_money_providers: entry.mobile_money_providers,
        };
      });

      const totalBanks = countries.reduce((sum, c) => sum + c.bank_count, 0);
      const totalMobileMoneyProviders = countries.reduce(
        (sum, c) => sum + c.mobile_money_provider_count,
        0
      );

      res.json({
        total: countries.length,
        total_banks: totalBanks,
        total_mobile_money_providers: totalMobileMoneyProviders,
        countries,
      });
    } catch (err) {
      return handleSdkError(res, err);
    }
  });

  // Country overview (metadata + banks + mobile-money summary)
  app.get("/countries/:code", (req, res) => {
    try {
      const entry = validateCountryParam(req.params.code);
      const metadata = getCountryMetadata(entry.code);
      const banks = hasBanksDataset(entry.code)
        ? getBanksByCountryWithLogos(entry.code, { clientId })
        : [];
      const mobileMoney = getMobileMoney(entry.code);

      res.json({
        metadata,
        banks_available: entry.banks_available,
        bank_count: banks.length,
        banks,
        mobile_money_available: mobileMoney.mobile_money_available,
        mobile_money_research_status: mobileMoney.research_status,
        mobile_money_provider_count: mobileMoney.providers.length,
        mobile_money_providers: mobileMoney.providers,
      });
    } catch (err) {
      return handleSdkError(res, err);
    }
  });

  // Country-specific banks endpoint
  app.get("/countries/:code/banks", (req, res) => {
    try {
      const entry = validateCountryParam(req.params.code);
      let banks = hasBanksDataset(entry.code)
        ? getBanksByCountryWithLogos(entry.code, { clientId })
        : [];

      const search = req.query.search ? String(req.query.search).trim().toLowerCase() : null;
      if (search) {
        banks = banks.filter((bank) => {
          const nameMatch = bank.name?.toLowerCase().includes(search);
          const codeMatch = bank.code?.toLowerCase().includes(search);
          const slugMatch = bank.slug?.toLowerCase().includes(search);
          const shortNameMatch = bank.short_name?.toLowerCase().includes(search);
          const aliasMatch =
            Array.isArray(bank.aliases) &&
            bank.aliases.some((a) => a.toLowerCase().includes(search));
          return nameMatch || codeMatch || slugMatch || shortNameMatch || aliasMatch;
        });
      }

      const typeFilter = req.query.type ? String(req.query.type).trim().toLowerCase() : null;
      if (typeFilter) {
        banks = banks.filter((bank) => bank.type?.toLowerCase() === typeFilter);
      }

      res.json({
        country: entry.code,
        country_name: entry.name,
        banks_available: entry.banks_available,
        total: banks.length,
        brandfetch_enabled: Boolean(clientId),
        banks,
      });
    } catch (err) {
      return handleSdkError(res, err);
    }
  });

  // Country-specific mobile-money providers endpoint
  app.get("/countries/:code/mobile-money", (req, res) => {
    try {
      const entry = validateCountryParam(req.params.code);
      const directory = getMobileMoney(entry.code);

      const category = req.query.category ? String(req.query.category).trim() : null;
      const integrationStatus = req.query.integration_status
        ? String(req.query.integration_status).trim()
        : null;
      const verifiedOnly = req.query.verified_only === "true";
      const search = req.query.search ? String(req.query.search).trim() : null;

      const providers = getMobileMoneyProviders({
        country: entry.code,
        category,
        integration_status: integrationStatus,
        verified_only: verifiedOnly,
        search,
      });

      const verifiedCount = directory.providers.filter(
        (p) => p.verification?.confidence === "verified" || p.verification?.confidence === "high"
      ).length;

      res.json({
        country: directory.country,
        country_name: directory.country_name,
        currencies: directory.currencies,
        mobile_money_available: directory.mobile_money_available,
        research_status: directory.research_status,
        last_verified_at: directory.last_verified_at,
        ...(directory.notes ? { notes: directory.notes } : {}),
        verified_provider_count: verifiedCount,
        total: providers.length,
        filters: {
          category,
          integration_status: integrationStatus,
          verified_only: verifiedOnly,
          search,
        },
        providers,
      });
    } catch (err) {
      return handleSdkError(res, err);
    }
  });

  // Global phone-prefix resolution endpoint (E.164 auto-detect or optional country query param)
  app.get("/mobile-money/resolve", (req, res) => {
    try {
      const phone = req.query.phone ? String(req.query.phone) : "";
      const country = req.query.country ? String(req.query.country) : null;
      const result = resolveMobileMoneyByPhone(phone, country);
      res.json(result);
    } catch (err) {
      return handleSdkError(res, err);
    }
  });

  // Country-scoped phone-prefix resolution endpoint (must precede :providerId route)
  app.get("/countries/:code/mobile-money/resolve", (req, res) => {
    try {
      const entry = validateCountryParam(req.params.code);
      const phone = req.query.phone ? String(req.query.phone) : "";
      const result = resolveMobileMoneyByPhone(phone, entry.code);
      res.json(result);
    } catch (err) {
      return handleSdkError(res, err);
    }
  });

  // Single mobile-money provider lookup by country and providerId
  app.get("/countries/:code/mobile-money/:providerId", (req, res) => {
    try {
      const entry = validateCountryParam(req.params.code);
      const providerId = String(req.params.providerId || "").trim().toLowerCase();

      if (!/^[a-z]{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(providerId)) {
        return res.status(400).json({
          error: `Invalid provider ID '${req.params.providerId}'. Expected format '<country>-<slug>' (e.g. 'gh-mtn-momo').`,
          code: "INVALID_PROVIDER_ID",
        });
      }

      const provider = getMobileMoneyProvider(entry.code, providerId);
      if (!provider) {
        return res.status(404).json({
          error: `Mobile-money provider '${providerId}' not found for country '${entry.code}'.`,
          code: "PROVIDER_NOT_FOUND",
        });
      }

      res.json({
        country: entry.code,
        country_name: entry.name,
        provider,
      });
    } catch (err) {
      return handleSdkError(res, err);
    }
  });

  // Read-only credential-free connector adapter discovery endpoint
  app.get("/connectors", (req, res) => {
    try {
      const protocols = getConnectorProtocolDefinitions();
      let adapters = listAvailableConnectorAdapters();

      const countryParam = req.query.country ? String(req.query.country).trim() : null;
      if (countryParam) {
        const entry = validateCountryParam(countryParam);
        adapters = adapters.filter((a) => a.countryCode === entry.code);
      }

      const protocolParam = req.query.protocol ? String(req.query.protocol).trim().toLowerCase() : null;
      if (protocolParam) {
        adapters = adapters.filter((a) => a.protocol === protocolParam);
      }

      res.json({
        credential_free: true,
        execution_boundary:
          "Looma Pay Connect provides credential-free reusable connector adapters. Looma Pay supplies merchant credentials, executes transactions, verifies outcomes, and manages ledgers.",
        total_protocols: protocols.length,
        total_adapters: adapters.length,
        protocols,
        adapters,
      });
    } catch (err) {
      return handleSdkError(res, err);
    }
  });

  // Shared brand registry endpoint (preserved)
  app.get("/brands", (_req, res) => {
    try {
      const brands = getAllBrands().map((brand) => ({
        ...brand,
        logo_url: buildBrandfetchLogoUrl(brand.domain, { clientId }),
      }));

      res.json({
        total: brands.length,
        brandfetch_enabled: Boolean(clientId),
        brands,
      });
    } catch (err) {
      return handleSdkError(res, err);
    }
  });

  // Legacy /banks?country=NG endpoint (preserved)
  app.get("/banks", (req, res) => {
    try {
      const country = String(req.query.country || "NG").trim().toUpperCase();
      const entry = validateCountryParam(country);
      let banks = hasBanksDataset(entry.code)
        ? getBanksByCountryWithLogos(entry.code, { clientId })
        : [];

      const search = req.query.search ? String(req.query.search).trim().toLowerCase() : null;
      if (search) {
        banks = banks.filter((bank) => {
          const nameMatch = bank.name?.toLowerCase().includes(search);
          const codeMatch = bank.code?.toLowerCase().includes(search);
          const slugMatch = bank.slug?.toLowerCase().includes(search);
          const shortNameMatch = bank.short_name?.toLowerCase().includes(search);
          const aliasMatch =
            Array.isArray(bank.aliases) &&
            bank.aliases.some((a) => a.toLowerCase().includes(search));
          return nameMatch || codeMatch || slugMatch || shortNameMatch || aliasMatch;
        });
      }

      const typeFilter = req.query.type ? String(req.query.type).trim().toLowerCase() : null;
      if (typeFilter) {
        banks = banks.filter((bank) => bank.type?.toLowerCase() === typeFilter);
      }

      res.json({
        country: entry.code,
        country_name: entry.name,
        banks_available: entry.banks_available,
        total: banks.length,
        brandfetch_enabled: Boolean(clientId),
        banks,
      });
    } catch (err) {
      return handleSdkError(res, err);
    }
  });

  // Legacy single bank lookup endpoint (preserved)
  app.get("/banks/:code", (req, res) => {
    try {
      const bankIdentifier = String(req.params.code || "").trim().toLowerCase();
      const country = String(req.query.country || "NG").trim().toUpperCase();
      const entry = validateCountryParam(country);

      const banks = hasBanksDataset(entry.code)
        ? getBanksByCountryWithLogos(entry.code, { clientId })
        : [];

      const bank = banks.find(
        (b) =>
          b.code.toLowerCase() === bankIdentifier ||
          b.slug.toLowerCase() === bankIdentifier ||
          (Array.isArray(b.aliases) && b.aliases.some((a) => a.toLowerCase() === bankIdentifier))
      );

      if (!bank) {
        return res.status(404).json({
          error: `Bank '${bankIdentifier}' not found in country '${entry.code}'`,
        });
      }

      res.json({
        country: entry.code,
        bank,
      });
    } catch (err) {
      return handleSdkError(res, err);
    }
  });

  // Root endpoint: JSON index for API clients, dynamic API Explorer for browsers
  app.get("/", (req, res) => {
    const accepts = req.headers.accept || "";
    if (!accepts.includes("text/html") && accepts.includes("application/json")) {
      return res.json({
        name: "Looma Pay Connect — Africa Bank & Mobile Money Directory API",
        version: "0.2.0",
        description:
          "Pan-African 54-country financial provider directory covering banks and country-specific mobile-money providers.",
        endpoints: {
          health: "/health",
          countries: "/countries",
          country_detail: "/countries/{code}",
          country_banks: "/countries/{code}/banks",
          country_mobile_money: "/countries/{code}/mobile-money",
          country_mobile_money_resolve: "/countries/{code}/mobile-money/resolve?phone={msisdn}",
          country_mobile_money_provider: "/countries/{code}/mobile-money/{providerId}",
          mobile_money_resolve: "/mobile-money/resolve?phone={e164_phone}",
          connectors: "/connectors",
          brands: "/brands",
          banks: "/banks?country=NG",
          bank_detail: "/banks/{code}?country=NG",
        },
        categories: MOBILE_MONEY_CATEGORIES,
        integration_statuses: INTEGRATION_STATUSES,
      });
    }

    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Looma Pay Connect — Pan-African Bank &amp; Mobile Money Directory</title>
  <style>
    :root {
      --bg: #090d16;
      --surface: #111827;
      --surface-2: #162032;
      --border: #1f2937;
      --accent: #10b981;
      --accent-hover: #059669;
      --accent-soft: rgba(16, 185, 129, 0.14);
      --text: #f3f4f6;
      --muted: #9ca3af;
      --code-bg: #030712;
      --blue: #60a5fa;
      --amber: #f59e0b;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    header {
      background: #0f172a;
      border-bottom: 1px solid var(--border);
      padding: 1rem 1.5rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 1rem;
    }
    .brand-title { font-size: 1.1rem; font-weight: 700; color: #fff; }
    .brand-sub { font-size: 0.8rem; color: var(--muted); }
    main { max-width: 1280px; margin: 0 auto; padding: 1.5rem; }
    .hero { margin-bottom: 1.5rem; }
    .hero h1 { font-size: 1.85rem; font-weight: 800; margin-bottom: 0.4rem; color: #fff; }
    .hero p { color: var(--muted); max-width: 820px; font-size: 0.98rem; }
    .stats-row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 1rem;
      margin-bottom: 1.75rem;
    }
    .stat-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 1.1rem;
    }
    .stat-value { font-size: 1.65rem; font-weight: 800; color: var(--accent); }
    .stat-label { font-size: 0.78rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    .explorer-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 1.5rem;
    }
    @media (max-width: 900px) { .explorer-grid { grid-template-columns: 1fr; } }
    .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .panel-header {
      background: var(--surface-2);
      padding: 0.85rem 1.15rem;
      border-bottom: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-weight: 600;
      font-size: 0.92rem;
    }
    .panel-body { padding: 1.15rem; flex: 1; }
    .endpoint-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
      margin-bottom: 1rem;
    }
    .tab {
      background: #1f2937;
      border: 1px solid var(--border);
      color: var(--muted);
      padding: 0.4rem 0.7rem;
      border-radius: 6px;
      font-size: 0.8rem;
      cursor: pointer;
    }
    .tab.active {
      background: var(--accent);
      color: #03130d;
      font-weight: 700;
      border-color: var(--accent);
    }
    .controls { display: flex; flex-direction: column; gap: 0.9rem; }
    .form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
    @media (max-width: 600px) { .form-row { grid-template-columns: 1fr; } }
    .form-group { display: flex; flex-direction: column; gap: 0.35rem; }
    label {
      font-size: 0.76rem;
      color: var(--muted);
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    select, input {
      background: #0b1120;
      border: 1px solid var(--border);
      color: #fff;
      padding: 0.6rem 0.8rem;
      border-radius: 8px;
      font-size: 0.92rem;
    }
    select:focus, input:focus { outline: 2px solid var(--accent); border-color: var(--accent); }
    .url-bar {
      display: flex;
      background: var(--code-bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow: hidden;
    }
    .url-method {
      background: #047857;
      color: #fff;
      font-weight: 700;
      font-size: 0.75rem;
      padding: 0.6rem 0.8rem;
      display: flex;
      align-items: center;
    }
    .url-input {
      flex: 1;
      background: transparent;
      border: none;
      color: #6ee7b7;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.84rem;
      padding: 0.6rem 0.8rem;
    }
    .btn {
      background: var(--accent);
      color: #03130d;
      font-weight: 700;
      border: none;
      border-radius: 8px;
      padding: 0.7rem 1.15rem;
      cursor: pointer;
      font-size: 0.92rem;
    }
    .btn:hover { background: var(--accent-hover); }
    pre {
      background: var(--code-bg);
      padding: 1rem;
      color: #e5e7eb;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.8rem;
      max-height: 460px;
      overflow: auto;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .cards-section { margin-top: 2rem; }
    .cards-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      gap: 1rem;
      margin-top: 1rem;
    }
    .record-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 1rem;
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
    }
    .record-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 0.5rem;
    }
    .record-title { font-weight: 700; font-size: 0.98rem; color: #fff; }
    .code-tag {
      font-family: ui-monospace, monospace;
      font-size: 0.74rem;
      background: #1f2937;
      color: #93c5fd;
      padding: 0.15rem 0.45rem;
      border-radius: 4px;
      font-weight: 600;
    }
    .status-tag {
      font-family: ui-monospace, monospace;
      font-size: 0.74rem;
      padding: 0.15rem 0.45rem;
      border-radius: 4px;
      font-weight: 600;
      width: fit-content;
    }
    .status-built { background: rgba(59, 130, 246, 0.18); color: #93c5fd; }
    .status-api { background: rgba(16, 185, 129, 0.16); color: #34d399; }
    .status-dir { background: rgba(156, 163, 175, 0.16); color: #d1d5db; }
    .status-inactive { background: rgba(239, 68, 68, 0.16); color: #fca5a5; }
    .record-meta { font-size: 0.82rem; color: var(--muted); display: flex; flex-direction: column; gap: 0.2rem; }
    .record-meta a { color: var(--blue); text-decoration: none; }
    .record-meta a:hover { text-decoration: underline; }
    .copy-btn {
      font-size: 0.75rem;
      background: #1f2937;
      color: #d1d5db;
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 0.25rem 0.55rem;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <header>
    <div>
      <div class="brand-title">Looma Pay Connect — Directory API</div>
      <div class="brand-sub">Credential-Free Pan-African Bank &amp; Mobile-Money Directory &amp; Connector Library (54 Countries)</div>
    </div>
    <div style="font-size: 0.82rem; color: var(--muted);">
      Public Financial Directory &middot; Zero Stored Credentials
    </div>
  </header>

  <main>
    <section class="hero">
      <h1>Pan-African Financial Provider Directory</h1>
      <p>Credential-free, publicly accessible bank and mobile-money provider directory and reusable connector adapter library covering all 54 African countries. Looma Pay manages provider credentials and executes transactions separately.</p>
    </section>

    <section class="stats-row" aria-label="Directory summary">
      <div class="stat-card">
        <div class="stat-value" id="stat-countries">—</div>
        <div class="stat-label">African Countries</div>
      </div>
      <div class="stat-card">
        <div class="stat-value" id="stat-momo">—</div>
        <div class="stat-label">Mobile-Money Records</div>
      </div>
      <div class="stat-card">
        <div class="stat-value" id="stat-banks">—</div>
        <div class="stat-label">Bank Records</div>
      </div>
      <div class="stat-card">
        <div class="stat-value" id="stat-momo-countries">—</div>
        <div class="stat-label">Countries with Verified MoMo</div>
      </div>
    </section>

    <section class="explorer-grid">
      <div class="panel">
        <div class="panel-header">
          <span>API Explorer</span>
          <span style="font-size: 0.78rem; color: var(--muted);">Live Query Builder</span>
        </div>
        <div class="panel-body">
          <div class="endpoint-tabs" role="tablist" aria-label="API endpoints">
            <button type="button" class="tab active" data-ep="mobile-money">GET /countries/:code/mobile-money</button>
            <button type="button" class="tab" data-ep="resolve">GET /countries/:code/mobile-money/resolve</button>
            <button type="button" class="tab" data-ep="connectors">GET /connectors</button>
            <button type="button" class="tab" data-ep="banks">GET /countries/:code/banks</button>
            <button type="button" class="tab" data-ep="countries">GET /countries</button>
            <button type="button" class="tab" data-ep="country-detail">GET /countries/:code</button>
            <button type="button" class="tab" data-ep="brands">GET /brands</button>
          </div>

          <div class="controls">
            <div class="form-group">
              <label for="country-select">Country (54 African Countries)</label>
              <select id="country-select"></select>
            </div>

            <div class="form-row">
              <div class="form-group">
                <label for="category-select">Mobile-Money Category</label>
                <select id="category-select">
                  <option value="">All Categories</option>
                  <option value="mobile_money">mobile_money</option>
                  <option value="digital_wallet">digital_wallet</option>
                  <option value="telecom_wallet">telecom_wallet</option>
                  <option value="bank_wallet">bank_wallet</option>
                  <option value="payment_service">payment_service</option>
                </select>
              </div>
              <div class="form-group">
                <label for="status-select">Integration Status</label>
                <select id="status-select">
                  <option value="">All Statuses</option>
                  <option value="connector_built">connector_built</option>
                  <option value="api_available">api_available</option>
                  <option value="directory_only">directory_only</option>
                  <option value="inactive">inactive</option>
                  <option value="sandbox_verified">sandbox_verified</option>
                  <option value="production_verified">production_verified</option>
                </select>
              </div>
            </div>

            <div class="form-row">
              <div class="form-group">
                <label for="search-input">Search Filter</label>
                <input type="text" id="search-input" placeholder="Filter by provider, brand, operator, or bank...">
              </div>
              <div class="form-group">
                <label for="phone-input">Phone Number (for /resolve)</label>
                <input type="text" id="phone-input" value="+233241234567" placeholder="+233241234567 or 0712345678">
              </div>
            </div>

            <div class="form-group">
              <label for="endpoint-url">Request URL</label>
              <div class="url-bar">
                <span class="url-method">GET</span>
                <input class="url-input" id="endpoint-url" readonly>
              </div>
            </div>

            <button type="button" class="btn" id="run-btn">Run Request</button>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <span>JSON Response</span>
          <div style="display: flex; gap: 0.5rem; align-items: center;">
            <span id="response-status" style="font-size: 0.8rem; color: var(--accent);">Ready</span>
            <button type="button" class="copy-btn" id="copy-btn">Copy JSON</button>
          </div>
        </div>
        <div class="panel-body" style="padding: 0;">
          <pre id="json-viewer">Loading directory...</pre>
        </div>
      </div>
    </section>

    <section class="cards-section">
      <h2 id="grid-heading" style="font-size: 1.25rem; font-weight: 700;">Directory Records</h2>
      <p id="grid-subtitle" style="color: var(--muted); font-size: 0.86rem; margin-top: 0.2rem;"></p>
      <div class="cards-grid" id="records-grid"></div>
    </section>
  </main>

  <script>
    let activeEndpoint = "mobile-money";

    function safeHref(url) {
      if (typeof url !== "string") return null;
      try {
        const parsed = new URL(url);
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
          return parsed.toString();
        }
      } catch {}
      return null;
    }

    function escapeHtml(value) {
      if (value === null || value === undefined) return "";
      return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function buildUrl() {
      const code = document.getElementById("country-select").value || "GH";
      const category = document.getElementById("category-select").value;
      const status = document.getElementById("status-select").value;
      const search = document.getElementById("search-input").value.trim();

      if (activeEndpoint === "mobile-money") {
        const params = new URLSearchParams();
        if (category) params.set("category", category);
        if (status) params.set("integration_status", status);
        if (search) params.set("search", search);
        const qs = params.toString();
        return "/countries/" + encodeURIComponent(code) + "/mobile-money" + (qs ? "?" + qs : "");
      }
      if (activeEndpoint === "resolve") {
        const phone = document.getElementById("phone-input").value.trim();
        const params = new URLSearchParams();
        if (phone) params.set("phone", phone);
        return "/countries/" + encodeURIComponent(code) + "/mobile-money/resolve?" + params.toString();
      }
      if (activeEndpoint === "banks") {
        const params = new URLSearchParams();
        if (search) params.set("search", search);
        const qs = params.toString();
        return "/countries/" + encodeURIComponent(code) + "/banks" + (qs ? "?" + qs : "");
      }
      if (activeEndpoint === "country-detail") {
        return "/countries/" + encodeURIComponent(code);
      }
      if (activeEndpoint === "connectors") {
        return "/connectors";
      }
      if (activeEndpoint === "brands") {
        return "/brands";
      }
      return "/countries";
    }

    function updateUrlInput() {
      document.getElementById("endpoint-url").value = buildUrl();
    }

    function renderProviders(providers, title) {
      const heading = document.getElementById("grid-heading");
      const subtitle = document.getElementById("grid-subtitle");
      const grid = document.getElementById("records-grid");
      heading.textContent = "Mobile-Money Providers";
      subtitle.textContent = title + " (" + providers.length + " record" + (providers.length === 1 ? "" : "s") + ")";

      if (!providers.length) {
        grid.innerHTML = '<div style="color: var(--muted); grid-column: 1 / -1;">No mobile-money providers found for the selected country or filters.</div>';
        return;
      }

      grid.innerHTML = providers.map((p) => {
        const site = safeHref(p.website);
        const docs = safeHref(p.api_documentation_url);
        const statusCls =
          p.integration_status === "connector_built"
            ? "status-built"
            : p.integration_status === "api_available"
              ? "status-api"
              : p.integration_status === "inactive"
                ? "status-inactive"
                : "status-dir";
        const prefixes = Array.isArray(p.msisdn_prefixes) && p.msisdn_prefixes.length
          ? p.msisdn_prefixes.slice(0, 8).join(", ") + (p.msisdn_prefixes.length > 8 ? " ..." : "")
          : null;
        return '<article class="record-card">' +
          '<div class="record-head">' +
            '<span class="record-title">' + escapeHtml(p.name) + '</span>' +
            '<span class="code-tag">' + escapeHtml(p.id) + '</span>' +
          '</div>' +
          '<span class="status-tag ' + statusCls + '">' + escapeHtml(p.integration_status) + '</span>' +
          '<div class="record-meta">' +
            '<div><strong>Operator:</strong> ' + escapeHtml(p.operator) + '</div>' +
            '<div><strong>Category:</strong> ' + escapeHtml(p.category) + ' &middot; <strong>Currency:</strong> ' + escapeHtml(p.currency) + '</div>' +
            '<div><strong>Confidence:</strong> ' + escapeHtml(p.verification?.confidence || "unverified") + '</div>' +
            (p.ussd_code ? '<div><strong>USSD:</strong> ' + escapeHtml(p.ussd_code) + '</div>' : '') +
            (prefixes ? '<div><strong>MSISDN Prefixes:</strong> ' + escapeHtml(prefixes) + '</div>' : '') +
            (site ? '<div><strong>Website:</strong> <a href="' + escapeHtml(site) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(site.replace(/^https?:\\/\\//, "")) + '</a></div>' : '') +
            (docs ? '<div><strong>API Docs:</strong> <a href="' + escapeHtml(docs) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(docs.replace(/^https?:\\/\\//, "")) + '</a></div>' : '') +
          '</div>' +
        '</article>';
      }).join("");
    }

    function renderBanks(banks, title) {
      const heading = document.getElementById("grid-heading");
      const subtitle = document.getElementById("grid-subtitle");
      const grid = document.getElementById("records-grid");
      heading.textContent = "Bank Directory";
      subtitle.textContent = title + " (" + banks.length + " record" + (banks.length === 1 ? "" : "s") + ")";

      if (!banks.length) {
        grid.innerHTML = '<div style="color: var(--muted); grid-column: 1 / -1;">No bank records available for this country yet.</div>';
        return;
      }

      grid.innerHTML = banks.map((b) => {
        const site = safeHref(b.website);
        return '<article class="record-card">' +
          '<div class="record-head">' +
            '<span class="record-title">' + escapeHtml(b.name) + '</span>' +
            '<span class="code-tag">' + escapeHtml(b.code) + '</span>' +
          '</div>' +
          '<div class="record-meta">' +
            '<div><strong>Type:</strong> ' + escapeHtml(b.type) + '</div>' +
            (b.ussd ? '<div><strong>USSD:</strong> ' + escapeHtml(b.ussd) + '</div>' : '') +
            (site ? '<div><strong>Website:</strong> <a href="' + escapeHtml(site) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(site.replace(/^https?:\\/\\//, "")) + '</a></div>' : '') +
          '</div>' +
        '</article>';
      }).join("");
    }

    function renderConnectors(adapters, protocolCount) {
      const heading = document.getElementById("grid-heading");
      const subtitle = document.getElementById("grid-subtitle");
      const grid = document.getElementById("records-grid");
      heading.textContent = "Reusable Connector Adapters";
      subtitle.textContent = adapters.length + " country-specific providers backed by " + protocolCount + " credential-free protocol adapters";

      grid.innerHTML = adapters.map((a) => {
        const docs = safeHref(a.apiDocumentationUrl);
        return '<article class="record-card">' +
          '<div class="record-head">' +
            '<span class="record-title">' + escapeHtml(a.name) + ' (' + escapeHtml(a.countryCode) + ')</span>' +
            '<span class="code-tag">' + escapeHtml(a.providerId) + '</span>' +
          '</div>' +
          '<span class="status-tag status-built">' + escapeHtml(a.protocol) + ' &middot; ' + escapeHtml(a.integrationStatus) + '</span>' +
          '<div class="record-meta">' +
            '<div><strong>Currency:</strong> ' + escapeHtml(a.currency) + ' &middot; <strong>Webhooks:</strong> ' + (a.webhookSupported ? 'parseWebhook()' : 'No') + '</div>' +
            '<div><strong>Operations:</strong> ' + escapeHtml((a.supportedOperations || []).join(", ")) + '</div>' +
            (docs ? '<div><strong>Docs:</strong> <a href="' + escapeHtml(docs) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(docs.replace(/^https?:\\/\\//, "")) + '</a></div>' : '') +
          '</div>' +
        '</article>';
      }).join("");
    }

    async function runRequest() {
      const url = buildUrl();
      updateUrlInput();
      const statusEl = document.getElementById("response-status");
      const viewer = document.getElementById("json-viewer");

      try {
        const res = await fetch(url);
        statusEl.textContent = res.status + " " + res.statusText;
        statusEl.style.color = res.ok ? "#10b981" : "#ef4444";
        const data = await res.json();
        viewer.textContent = JSON.stringify(data, null, 2);

        if (Array.isArray(data.matches)) {
          renderProviders(
            data.matches,
            "Resolved " + (data.normalized_phone || "") + " (" + (data.country_name || data.country || "") + ")"
          );
        } else if (Array.isArray(data.adapters)) {
          renderConnectors(data.adapters, data.total_protocols);
        } else if (Array.isArray(data.providers)) {
          renderProviders(data.providers, (data.country_name || data.country || "Country"));
        } else if (Array.isArray(data.mobile_money_providers)) {
          renderProviders(data.mobile_money_providers, data.metadata?.country_name || "Country");
        } else if (Array.isArray(data.banks)) {
          renderBanks(data.banks, data.country_name || data.country || "Country");
        }
      } catch (err) {
        statusEl.textContent = "Error";
        statusEl.style.color = "#ef4444";
        viewer.textContent = "Request failed: " + err.message;
      }
    }

    async function bootstrap() {
      const res = await fetch("/countries");
      const data = await res.json();

      document.getElementById("stat-countries").textContent = String(data.total);
      document.getElementById("stat-momo").textContent = String(data.total_mobile_money_providers);
      document.getElementById("stat-banks").textContent = String(data.total_banks);
      const momoCountries = data.countries.filter((c) => c.mobile_money_available).length;
      document.getElementById("stat-momo-countries").textContent = String(momoCountries);

      const select = document.getElementById("country-select");
      select.innerHTML = data.countries.map((c) =>
        '<option value="' + escapeHtml(c.code) + '"' + (c.code === "GH" ? ' selected' : '') + '>' +
          escapeHtml(c.name) + ' (' + escapeHtml(c.code) + (c.calling_code ? ', ' + escapeHtml(c.calling_code) : '') + ') — ' +
          c.mobile_money_provider_count + ' MoMo, ' + c.bank_count + ' Banks' +
        '</option>'
      ).join("");

      updateUrlInput();
      await runRequest();
    }

    document.querySelectorAll(".tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        activeEndpoint = tab.getAttribute("data-ep");
        document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
        runRequest();
      });
    });

    document.getElementById("country-select").addEventListener("change", runRequest);
    document.getElementById("category-select").addEventListener("change", runRequest);
    document.getElementById("status-select").addEventListener("change", runRequest);
    document.getElementById("search-input").addEventListener("input", updateUrlInput);
    document.getElementById("phone-input").addEventListener("input", updateUrlInput);
    document.getElementById("run-btn").addEventListener("click", runRequest);
    document.getElementById("copy-btn").addEventListener("click", async () => {
      const btn = document.getElementById("copy-btn");
      await navigator.clipboard.writeText(document.getElementById("json-viewer").textContent);
      btn.textContent = "Copied";
      setTimeout(() => { btn.textContent = "Copy JSON"; }, 1200);
    });

    bootstrap();
  </script>
</body>
</html>`);
  });

  return app;
}
