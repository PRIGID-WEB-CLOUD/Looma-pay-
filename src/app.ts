// LOOMA PAY — Express Application Factory (shared by Node.js server.ts and Cloudflare Worker src/worker.ts)

import crypto from "crypto";
import express, { Request, Response } from "express";
import { AdminAuthError, loomaPayPlatform } from "./core/platform";
import { parseDisplayAmountToMinor, CurrencyCode, isSupportedCurrency } from "./core/money";
import { parseGatewayAmountToMinor, sanitizeGatewayEmail } from "./core/gateway";
import { sanitizeCheckoutAddress, CheckoutAddress } from "./core/checkoutHandoff";
import { parseBasicAuthCredentials, OAuthConnectScope } from "./core/connect";
import { classifyLedgerDbError } from "./core/ledgerReconciliation";
import { isDatabaseConfigured } from "./db/index";
import {
  commitPlatformState,
  getPersistenceStatus,
  checkDatabaseHealth,
} from "./db/persistence";
import {
  readRelationalAdminLedgerView,
  runRelationalSnapshotReconciliation,
  verifyRelationalLedgerIntegrity,
} from "./db/relationalLedger";
import { validateBusinessSettlementMethodType } from "./utils/businessSettlementMethods";
import { connectDirectoryRouter } from "./connect/directoryRouter";
import {
  createConfiguredConnectorRegistry,
  hasConfiguredConnectorExecution,
  type EnvRecord,
} from "./connect/connectorRegistry";
import {
  executeConfiguredCheckoutCollect,
  executeConfiguredDisbursement,
  resolveProviderIdForCheckout,
  resolveProviderIdForTransferOrPayout,
} from "./connect/connectorExecution";
import {
  createApiTelemetryMiddleware,
  createRateLimitMiddleware,
} from "./middleware/rateLimit";
import { createPlatformDomainsRouter } from "./routes/platformDomainsRouter";
import { fxEngineService, createLiveHttpFxRateProvider } from "./core/fx";
import { virtualAccountsService, createLoomaLedgerVirtualAccountAdapter } from "./core/virtualAccounts";
import { cardIssuingService, createLoomaLedgerCardIssuingAdapter } from "./core/issuing";
import { loomaTaxService } from "./core/loomaTax";
import { settlementAccountsService } from "./core/settlementAccounts";

export function createLoomaPayApp(options?: {
  autoPersist?: boolean;
  connectorEnv?: EnvRecord;
  connectorFetch?: typeof globalThis.fetch;
}) {
  const app = express();
  if (!fxEngineService.getRateProviderStatus().configured) {
    fxEngineService.setRateProvider(
      createLiveHttpFxRateProvider({ fetchFn: options?.connectorFetch })
    );
  }
  if (!virtualAccountsService.getPartnerStatus().configured) {
    virtualAccountsService.setPartnerAdapter(createLoomaLedgerVirtualAccountAdapter());
  }
  if (!cardIssuingService.getPartnerStatus().configured) {
    cardIssuingService.setPartnerAdapter(createLoomaLedgerCardIssuingAdapter());
  }
  const getConnectorRegistry = () =>
    createConfiguredConnectorRegistry(options?.connectorEnv ?? process.env, {
      fetch: options?.connectorFetch,
    });

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as any).rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(express.urlencoded({ extended: false, limit: '256kb' }));

  // Security headers, request telemetry & API rate limiting
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(createApiTelemetryMiddleware());
  app.use(
    '/v1',
    createRateLimitMiddleware({
      windowMs: 60_000,
      maxRequests: 600,
      keyPrefix: 'looma-v1',
    })
  );

  // Atomically commit relational ledger + runtime snapshot inside a PostgreSQL transaction BEFORE replying.
  // If PostgreSQL rejects any double-entry/idempotency/immutability invariant, in-memory state rolls back cleanly.
  if (options?.autoPersist !== false) {
    app.use((req, res, next) => {
      const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
      if (!isMutating || !isDatabaseConfigured()) {
        return next();
      }

      const preMutationSnapshot = loomaPayPlatform.exportState();
      const preMutationCardIssuing = cardIssuingService.exportState();
      const preMutationLoomaTax = loomaTaxService.exportState();
      const preMutationSettlementAccounts = settlementAccountsService.exportState();
      const origJson = res.json.bind(res);
      let commitStarted = false;

      (res as any).json = (body: unknown) => {
        if (commitStarted || res.statusCode >= 500) {
          return origJson(body);
        }
        commitStarted = true;
        void commitPlatformState(loomaPayPlatform)
          .then(() => {
            origJson(body);
          })
          .catch((err) => {
            try {
              loomaPayPlatform.hydrateState(preMutationSnapshot);
              cardIssuingService.hydrateState(preMutationCardIssuing);
              loomaTaxService.hydrateState(preMutationLoomaTax);
              settlementAccountsService.hydrateState(preMutationSettlementAccounts);
            } catch (rollbackErr: any) {
              console.error('[LOOMA PAY] Critical rollback error:', rollbackErr?.message || rollbackErr);
            }
            const classified = classifyLedgerDbError(err);
            console.error('[LOOMA PAY] Relational commit failed and rolled back:', classified.message);
            if (!res.headersSent) {
              res.status(classified.statusCode);
              origJson({
                error: classified.message,
                code: classified.code,
                rolledBack: true,
              });
            }
          });
        return res;
      };

      return next();
    });
  }

  // Bearer & HttpOnly cookie session resolution with CSRF protection for cookie-authenticated mutations
  const SESSION_COOKIE_NAME = 'looma_session';
  const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days (persists until explicit logout)

  const extractBearerToken = (req: Request): string | null => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    return token.length > 0 ? token : null;
  };

  const extractSessionCookie = (req: Request): string | null => {
    const raw = req.headers.cookie;
    if (!raw) return null;
    for (const part of raw.split(';')) {
      const eq = part.indexOf('=');
      if (eq === -1) continue;
      const key = part.slice(0, eq).trim();
      if (key === SESSION_COOKIE_NAME) {
        const val = decodeURIComponent(part.slice(eq + 1).trim());
        return val.length > 0 ? val : null;
      }
    }
    return null;
  };

  const setSessionCookie = (res: Response, token: string) => {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${SESSION_MAX_AGE_SECONDS}`
    );
  };

  const clearSessionCookie = (res: Response) => {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
    );
  };

  const hasValidCsrfCheck = (req: Request): boolean => {
    if (req.headers['x-requested-with']) return true;
    const origin = req.headers.origin;
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
    if (typeof origin === 'string' && expectedHost) {
      try {
        return new URL(origin).host.toLowerCase() === expectedHost;
      } catch {
        return false;
      }
    }
    return false;
  };

  app.use('/v1', (req, res, next) => {
    if (
      req.path.startsWith('/developer/') ||
      req.path.startsWith('/connect/') ||
      req.path.startsWith('/webhooks/') ||
      req.path.startsWith('/payments/') ||
      req.path === '/oauth/token' ||
      req.path === '/oauth/access_token' ||
      req.path === '/oauth/deauthorize' ||
      req.path === '/oauth/revoke' ||
      req.path === '/oauth/account'
    ) {
      return next();
    }
    if (
      req.path === '/auth/login' ||
      req.path === '/auth/register' ||
      req.path === '/admin/auth/status' ||
      req.path === '/admin/auth/login' ||
      req.path === '/admin/auth/bootstrap' ||
      req.path === '/health' ||
      req.path === '/ready' ||
      req.path === '/openapi.json' ||
      req.path.startsWith('/public/')
    ) {
      return next();
    }

    const bearerToken = extractBearerToken(req);
    const cookieToken = extractSessionCookie(req);
    if (!bearerToken && !cookieToken) return next();

    let token: string | null = null;
    let user = bearerToken ? loomaPayPlatform.verifySessionToken(bearerToken) : null;
    if (user && bearerToken) {
      token = bearerToken;
    } else if (cookieToken) {
      user = loomaPayPlatform.verifySessionToken(cookieToken);
      if (user) {
        token = cookieToken;
      }
    }

    if (!user || !token) {
      if (cookieToken) {
        clearSessionCookie(res);
      }
      // Allow session check and auth routes (/v1/auth/session, /v1/auth/logout, etc.) to proceed cleanly
      if (req.path.startsWith('/auth/')) return next();
      return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    }

    // Enforce Origin or X-Requested-With check on cookie-authenticated state-changing requests
    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
    if (token === cookieToken && !bearerToken && isMutating && !hasValidCsrfCheck(req)) {
      return res.status(403).json({ error: 'Cross-site request blocked. Please retry from Looma Pay.' });
    }

    (req as any).authToken = token;
    (req as any).authUser = user;
    return loomaPayPlatform.runAsUser(user.id, () => next());
  });

  const getSnapshotForRequest = (req: Request) => {
    const authUser = (req as any).authUser;
    if (authUser) {
      const wantsAdminScope =
        req.query?.scope === 'admin' &&
        authUser.status === 'ACTIVE' &&
        authUser.adminRole &&
        authUser.adminRole !== 'NONE';
      return loomaPayPlatform.runAsUser(authUser.id, () =>
        loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: !wantsAdminScope })
      );
    }
    return loomaPayPlatform.getFullPlatformSnapshot();
  };

  const requireAccountType = (req: Request, res: Response, expected: 'PERSONAL' | 'BUSINESS'): boolean => {
    const authUser = (req as any).authUser;
    if (authUser && authUser.accountType !== expected) {
      res.status(403).json({
        error:
          expected === 'BUSINESS'
            ? 'Business account access is required for this action.'
            : 'Personal account access is required for this action.',
      });
      return false;
    }
    return true;
  };

  // ============================================================================
  // HEALTH & READINESS CHECKS (Section 23)
  // ============================================================================
  app.get('/v1/health', async (_req: Request, res: Response) => {
    const persistence = getPersistenceStatus();
    const dbHealth = await checkDatabaseHealth();
    let ledgerIntegrity = false;
    let ledgerSource: 'postgres_relational' | 'memory' = 'memory';
    try {
      if (isDatabaseConfigured()) {
        const relIntegrity = await verifyRelationalLedgerIntegrity();
        ledgerIntegrity = relIntegrity.valid;
        ledgerSource = 'postgres_relational';
      } else {
        ledgerIntegrity = loomaPayPlatform.ledger.verifyLedgerIntegrity().valid;
        ledgerSource = 'memory';
      }
    } catch (err: any) {
      console.error('[LOOMA PAY] /v1/health relational check failed:', err?.message || err);
      ledgerIntegrity = false;
    }

    const healthy = ledgerIntegrity && persistence.ready && dbHealth.ok;
    res.status(healthy ? 200 : 503).json({
      status: healthy ? 'HEALTHY' : 'DEGRADED',
      service: 'looma-pay-core-api',
      version: '1.0.0',
      environment: process.env.APP_ENV || 'sandbox',
      database: persistence.backend,
      databaseHealth: dbHealth,
      ledgerSource,
      liveMoneyActive: hasConfiguredConnectorExecution(options?.connectorEnv ?? process.env),
      ledgerIntegrity,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/v1/ready', async (_req: Request, res: Response) => {
    try {
      const integrity = isDatabaseConfigured()
        ? await verifyRelationalLedgerIntegrity()
        : loomaPayPlatform.ledger.verifyLedgerIntegrity();
      res.status(integrity.valid ? 200 : 503).json({
        ready: integrity.valid,
        checkedEntries: integrity.totalEntriesChecked,
        currencies: integrity.currenciesVerified,
        source: isDatabaseConfigured() ? 'postgres_relational' : 'memory',
      });
    } catch (err: any) {
      res.status(503).json({
        ready: false,
        error: err?.message || 'Failed to verify relational ledger readiness.',
      });
    }
  });

  // ============================================================================
  // LOOMA PAY CONNECT DIRECTORY & RUNTIME CONNECTOR EXECUTION / WEBHOOKS
  // ============================================================================
  app.use('/v1/connect/directory', connectDirectoryRouter);

  app.get('/v1/connect/connectors/:providerId/status/:transactionId', async (req: Request, res: Response) => {
    try {
      const providerId = String(req.params.providerId || '').trim().toLowerCase();
      const transactionId = String(req.params.transactionId || '').trim();
      const registry = getConnectorRegistry();
      if (!registry.has(providerId)) {
        return res.status(404).json({
          error: `Connector '${providerId}' is not configured with live credentials in this runtime.`,
        });
      }
      const connector = registry.get(providerId)!;
      if (typeof connector.getTransactionStatus !== 'function') {
        return res.status(400).json({
          error: `Connector '${providerId}' does not support transaction status inquiry.`,
        });
      }
      const status = await connector.getTransactionStatus(transactionId);
      return res.json({ providerId, status });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to query transaction status.' });
    }
  });

  app.get('/v1/connect/connectors/:providerId/balance', async (req: Request, res: Response) => {
    try {
      const providerId = String(req.params.providerId || '').trim().toLowerCase();
      const registry = getConnectorRegistry();
      if (!registry.has(providerId)) {
        return res.status(404).json({
          error: `Connector '${providerId}' is not configured with live credentials in this runtime.`,
        });
      }
      const connector = registry.get(providerId)!;
      if (typeof connector.getBalance !== 'function') {
        return res.status(400).json({
          error: `Connector '${providerId}' does not support balance inquiry.`,
        });
      }
      const balance = await connector.getBalance();
      return res.json({ providerId, balance });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to query connector balance.' });
    }
  });

  app.post('/v1/webhooks/connect/:providerId', (req: Request, res: Response) => {
    try {
      const providerId = String(req.params.providerId || '').trim().toLowerCase();
      const registry = getConnectorRegistry();
      if (!registry.has(providerId)) {
        return res.status(404).json({
          error: `Connector '${providerId}' is not configured with live credentials in this runtime.`,
        });
      }
      const connector = registry.get(providerId)!;
      if (typeof connector.parseWebhook !== 'function') {
        return res.status(400).json({
          error: `Connector '${providerId}' does not support inbound webhooks.`,
        });
      }
      const normalizedHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') {
          normalizedHeaders[k] = v;
        } else if (Array.isArray(v) && v.length > 0) {
          normalizedHeaders[k] = v[0];
        }
      }
      const event = connector.parseWebhook({
        headers: normalizedHeaders,
        body: req.body,
        rawBody: typeof (req as any).rawBody === 'string' ? (req as any).rawBody : undefined,
      });

      const providerEventId =
        event.transactionId ||
        event.providerReceiptNumber ||
        `${event.referenceId || 'unknown'}:${event.status}`;
      const rawTimestampHeader =
        normalizedHeaders['x-webhook-timestamp'] || normalizedHeaders['x-timestamp'];
      const eventTimestampMs = rawTimestampHeader
        ? Number(rawTimestampHeader) * (rawTimestampHeader.length <= 10 ? 1000 : 1)
        : undefined;
      const dedup = loomaPayPlatform.recordInboundProviderWebhookEvent({
        providerId,
        eventId: providerEventId,
        referenceId: event.referenceId || undefined,
        status: event.status,
        eventTimestampMs: Number.isFinite(eventTimestampMs) ? eventTimestampMs : undefined,
      });
      if (dedup.duplicate) {
        return res.json({
          received: true,
          duplicate: true,
          providerId,
          event,
          settledIntentId: null,
        });
      }

      let settledIntentId: string | null = null;
      if (event.status === 'succeeded' && event.referenceId) {
        const candidateIntent = loomaPayPlatform.getPaymentIntentById(event.referenceId);
        if (
          candidateIntent &&
          candidateIntent.status !== 'SUCCEEDED' &&
          candidateIntent.status !== 'CANCELLED' &&
          candidateIntent.status !== 'REVERSED'
        ) {
          const settled = loomaPayPlatform.confirmPaymentIntent({
            paymentIntentId: candidateIntent.id,
            paymentMethod: (candidateIntent.paymentMethod || 'MTN_MOMO_GH') as
              | 'CARD_3DS'
              | 'LOOMA_WALLET'
              | 'MTN_MOMO_GH'
              | 'TELECEL_CASH_GH',
            payerIdentifier:
              event.transactionId || event.providerReceiptNumber || event.referenceId,
            customerName: candidateIntent.customerName || 'Verified Webhook Customer',
            customerEmail: candidateIntent.customerEmail,
            customerPhone: candidateIntent.customerPhone,
            simulateOutcome: 'SUCCEED',
            useExternalClearing: true,
          });
          settled.intent.isSimulated = false;
          settled.intent.providerId = providerId;
          settled.intent.providerTransactionId = event.transactionId || settled.intent.providerTransactionId;
          settled.intent.providerEvidence = [
            ...(settled.intent.providerEvidence || []),
            {
              recordedAt: new Date().toISOString(),
              source: 'VERIFIED_PROVIDER_WEBHOOK',
              providerId,
              providerEventId,
              status: event.status,
            },
          ];
          if (settled.transaction) {
            settled.transaction.isSimulated = false;
          }
          settledIntentId = candidateIntent.id;
        }
      } else if ((event.status === 'failed' || event.status === 'cancelled') && event.referenceId) {
        const candidateIntent = loomaPayPlatform.getPaymentIntentById(event.referenceId);
        if (
          candidateIntent &&
          (candidateIntent.status === 'PROCESSING' ||
            candidateIntent.status === 'REQUIRES_ACTION' ||
            candidateIntent.status === 'CREATED')
        ) {
          candidateIntent.status = event.status === 'cancelled' ? 'CANCELLED' : 'FAILED';
          candidateIntent.providerEvidence = [
            ...(candidateIntent.providerEvidence || []),
            {
              recordedAt: new Date().toISOString(),
              source: 'VERIFIED_PROVIDER_WEBHOOK',
              providerId,
              providerEventId,
              status: event.status,
            },
          ];
        }
      }

      return res.json({
        received: true,
        duplicate: false,
        providerId,
        event,
        settledIntentId,
      });
    } catch (err: any) {
      return res.status(400).json({
        error: err?.message || 'Invalid provider webhook payload or signature.',
      });
    }
  });

  // ============================================================================
  // OPENAPI 3.1.0 SPECIFICATION (Section 16)
  // ============================================================================
  app.get('/v1/openapi.json', (_req: Request, res: Response) => {
    res.json({
      openapi: '3.1.0',
      info: {
        title: 'LOOMA PAY Financial Infrastructure API',
        version: '1.0.0',
        description:
          'Double-entry accounting ledger, multi-currency financial accounts, payment orchestration, checkout intents, creator revenue sharing, and compliance administration API for Looma Group.',
      },
      servers: [{ url: '/', description: 'Looma Pay Gateway Runtime' }],
      paths: {
        '/v1/health': { get: { summary: 'Check API gateway readiness, PostgreSQL persistence, and ledger health' } },
        '/v1/ready': { get: { summary: 'Verify double-entry ledger trial balance readiness across all currencies' } },
        '/v1/me': { get: { summary: 'Get authenticated Looma Auth user identity' } },
        '/v1/financial-profile': { get: { summary: 'Get financial KYC tier, sanctions status, and limits' } },
        '/v1/kyc/status': { get: { summary: 'Get financial KYC verification status' } },
        '/v1/kyc/submit': { post: { summary: 'Submit financial KYC verification documents' } },
        '/v1/accounts': {
          get: { summary: 'List personal and business financial accounts with exact minor-unit balances' },
          post: { summary: 'Provision a new multi-currency financial account and double-entry liability ledger account' },
        },
        '/v1/accounts/{id}': {
          get: { summary: 'Get financial account details' },
          patch: { summary: 'Update financial account label' },
          delete: { summary: 'Close a zero-balance non-primary financial account' },
        },
        '/v1/accounts/{id}/balance': { get: { summary: 'Get available, pending, reserved, and posted balance in minor units' } },
        '/v1/accounts/{id}/transactions': { get: { summary: 'List immutable transactions for an account' } },
        '/v1/accounts/{id}/statement': { get: { summary: 'Generate double-entry account statement and balance summary' } },
        '/v1/businesses/{id}/statements': {
          get: { summary: 'Generate reconciled Stripe-grade business financial statement from immutable ledger entries' },
        },
        '/v1/businesses/{id}/statements/export.pdf': {
          get: { summary: 'Export formatted multi-page PDF business financial statement' },
        },
        '/v1/businesses/{id}/statements/export.csv': {
          get: { summary: 'Export full 20-column ledger-backed business financial statement CSV' },
        },
        '/v1/businesses/{id}/statements/export.xlsx': {
          get: { summary: 'Export multi-sheet OOXML Excel (.xlsx) business financial statement workbook' },
        },
        '/v1/accounts/{id}/deposit': { post: { summary: 'Deposit funds into a financial account with double-entry clearing' } },
        '/v1/transfers': { post: { summary: 'Execute internal or domestic mobile-money/bank transfer with idempotency protection' } },
        '/v1/payment-intents': { post: { summary: 'Create a Looma Checkout payment intent' } },
        '/v1/payment-intents/{id}': {
          get: { summary: 'Retrieve checkout payment intent status' },
          patch: { summary: 'Update an open checkout payment intent' },
          delete: { summary: 'Cancel and delete an open checkout payment intent' },
        },
        '/v1/payment-intents/{id}/confirm': { post: { summary: 'Server-side confirmation of payment intent' } },
        '/api/payments/initialize': {
          post: {
            summary:
              'Initialize a hosted payment (Bearer merchant secret key, optionally with Looma-Account Connect ID) and return { checkoutUrl, reference }',
          },
        },
        '/checkout/{reference}': {
          get: {
            summary:
              'Hosted checkout page where buyer completes payment and is redirected to callbackUrl?reference=...',
          },
        },
        '/api/payments/verify/{reference}': {
          get: {
            summary:
              'Verify authoritative payment status (paid, pending, failed, refunded), amount, currency, and transactionId',
          },
        },
        '/api/payments/refund': {
          post: {
            summary:
              'Issue a merchant-authenticated double-entry refund by reference or transactionId and dispatch signed webhook',
          },
        },
        '/oauth/authorize': {
          get: {
            summary:
              'OAuth 2.0 Connect Merchant Consent page (response_type=code, client_id, redirect_uri, scope, state, PKCE S256)',
          },
        },
        '/oauth/token': {
          post: {
            summary:
              'Exchange authorization_code using your default Business Secret API Key to receive the connected merchant Connect ID (lp_acct_*)',
          },
        },
        '/oauth/deauthorize': {
          post: {
            summary:
              'Platform-initiated Connect deauthorization revoking merchant Connect ID authorization using default Secret API Key',
          },
        },
        '/oauth/revoke': {
          post: {
            summary: 'Alias for /oauth/deauthorize to revoke a connected merchant authorization',
          },
        },
        '/api/connect/account': {
          get: {
            summary:
              'Retrieve connected merchant account profile, looma_merchant_id (lp_acct_*), KYB status, and granted scopes using default Secret Key + Looma-Account header',
          },
        },
        '/v1/developer/products/{productId}': {
          get: { summary: 'Retrieve merchant product or subscription plan pricing metadata using Publishable or Secret Key' },
        },
        '/v1/developer/checkout-forms': {
          post: { summary: 'Create a server-priced or dynamic hosted checkout form using a Business Secret API Key' },
        },
        '/v1/developer/checkout-sessions': {
          get: { summary: 'List API-generated checkout sessions for the authenticated merchant' },
          post: { summary: 'Create a dynamic hosted checkout session from an external merchant backend' },
        },
        '/v1/developer/checkout-sessions/{id}': {
          get: { summary: 'Retrieve checkout session status and settlement details by ID' },
        },
        '/v1/payment-links': { post: { summary: 'Create shareable payment collection link' } },
        '/v1/businesses/{id}/refunds': { post: { summary: 'Issue contra-reversal refund for a settled payment' } },
        '/v1/businesses/{id}/payouts': { post: { summary: 'Initiate payout with dual-approval enforcement' } },
        '/v1/developers/apps': { post: { summary: 'Register developer API application' } },
        '/v1/developers/api-keys': { post: { summary: 'Roll or provision scoped API keys' } },
        '/v1/developers/webhooks': { post: { summary: 'Register HMAC-SHA256 signed webhook endpoint' } },
        '/v1/admin/ledger': { get: { summary: 'Read authoritative chart of accounts, journal entries, and trial balances from PostgreSQL relational tables' } },
        '/v1/admin/ledger/verify': { get: { summary: 'Run full double-entry trial balance invariant verification against PostgreSQL relational ledger' } },
        '/v1/admin/ledger/reconcile': { get: { summary: 'Reconcile runtime snapshot against authoritative PostgreSQL relational ledger tables' } },
      },
    });
  });

  // ============================================================================
  // SHARED AUTHENTICATION (SIGN IN, CREATE ACCOUNT WITH ACCOUNT TYPE, LOGOUT)
  // ============================================================================
  app.post('/v1/auth/register', (req: Request, res: Response) => {
    try {
      const {
        accountType,
        fullName,
        email,
        password,
        phone,
        countryCode,
        defaultCurrency,
        businessName,
        industry,
        annualRevenue,
        employeeCount,
        websiteUrl,
        socialLinks,
      } = req.body || {};
      if (
        defaultCurrency !== undefined &&
        defaultCurrency !== null &&
        defaultCurrency !== '' &&
        !isSupportedCurrency(String(defaultCurrency))
      ) {
        return res.status(400).json({ error: `Unsupported currency: ${defaultCurrency}` });
      }
      const result = loomaPayPlatform.registerAccount({
        accountType,
        fullName: String(fullName || ''),
        email: String(email || ''),
        password: String(password || ''),
        phone: typeof phone === 'string' ? phone : undefined,
        countryCode: typeof countryCode === 'string' ? countryCode : undefined,
        defaultCurrency: defaultCurrency ? (defaultCurrency as CurrencyCode) : undefined,
        businessName: typeof businessName === 'string' ? businessName : undefined,
        industry: typeof industry === 'string' ? industry : undefined,
        annualRevenue: typeof annualRevenue === 'string' ? annualRevenue : undefined,
        employeeCount: typeof employeeCount === 'string' ? employeeCount : undefined,
        websiteUrl: typeof websiteUrl === 'string' ? websiteUrl : undefined,
        socialLinks: socialLinks !== undefined ? socialLinks : undefined,
      });
      const snapshot = loomaPayPlatform.runAsUser(result.user.id, () =>
        loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: true })
      );
      setSessionCookie(res, result.token);
      res.status(201).json({
        token: result.token,
        user: result.user,
        snapshot,
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Unable to create account.' });
    }
  });

  app.post('/v1/auth/login', (req: Request, res: Response) => {
    try {
      const { email, password } = req.body || {};
      if (!email || !password) {
        return res.status(400).json({ error: 'Please enter both your email and password.' });
      }
      const result = loomaPayPlatform.authenticateWithPassword(String(email), String(password));
      const snapshot = loomaPayPlatform.runAsUser(result.user.id, () =>
        loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: true })
      );
      setSessionCookie(res, result.token);
      res.json({
        token: result.token,
        user: result.user,
        snapshot,
      });
    } catch (err: any) {
      res.status(401).json({ error: err.message || 'Invalid email or password.' });
    }
  });

  app.get('/v1/auth/session', (req: Request, res: Response) => {
    const authUser = (req as any).authUser;
    const authToken = (req as any).authToken;
    if (!authUser || !authToken) {
      return res.json({ authenticated: false });
    }
    const wantsAdminScope =
      req.query?.scope === 'admin' &&
      authUser.status === 'ACTIVE' &&
      authUser.adminRole &&
      authUser.adminRole !== 'NONE';
    const snapshot = loomaPayPlatform.runAsUser(authUser.id, () =>
      loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: !wantsAdminScope })
    );
    return res.json({
      authenticated: true,
      token: authToken,
      user: authUser,
      snapshot,
    });
  });

  app.post('/v1/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req) || extractSessionCookie(req);
    if (token) {
      loomaPayPlatform.revokeSessionToken(token);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // Dedicated Administrator Authentication Portal endpoints
  const getConfiguredAdminPasscode = (): string =>
    String(options?.connectorEnv?.LOOMA_ADMIN_PASSCODE ?? process.env.LOOMA_ADMIN_PASSCODE ?? '').trim();

  const verifyConfiguredAdminPasscode = (provided: unknown): boolean => {
    const expected = getConfiguredAdminPasscode();
    if (!expected) return true;
    if (typeof provided !== 'string' || !provided.trim()) return false;
    const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest();
    const providedDigest = crypto.createHash('sha256').update(provided.trim(), 'utf8').digest();
    return crypto.timingSafeEqual(expectedDigest, providedDigest);
  };

  const adminAuthRateLimit = createRateLimitMiddleware({
    windowMs: 60_000,
    maxRequests: 25,
    keyPrefix: 'looma-admin-auth',
  });

  app.get('/v1/admin/auth/status', (_req: Request, res: Response) => {
    res.json({
      hasAdminAccount: loomaPayPlatform.hasConfiguredAdminAccount(),
      passcodeRequired: getConfiguredAdminPasscode().length > 0,
    });
  });

  app.post('/v1/admin/auth/login', adminAuthRateLimit, (req: Request, res: Response) => {
    try {
      const { email, password, adminPasscode } = req.body || {};
      if (!email || !password) {
        return res.status(400).json({ error: 'Please enter both your administrator email and password.' });
      }
      if (!verifyConfiguredAdminPasscode(adminPasscode)) {
        return res.status(401).json({ error: 'Invalid administrator credentials or access passcode.' });
      }
      const result = loomaPayPlatform.authenticateAdminWithPassword(String(email), String(password));
      const snapshot = loomaPayPlatform.runAsUser(result.user.id, () =>
        loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: false })
      );
      setSessionCookie(res, result.token);
      return res.json({
        token: result.token,
        user: result.user,
        snapshot,
      });
    } catch (err: any) {
      const status = err instanceof AdminAuthError ? err.statusCode : 401;
      return res.status(status).json({ error: err?.message || 'Unable to sign in to Looma Admin.' });
    }
  });

  app.post('/v1/admin/auth/bootstrap', adminAuthRateLimit, (req: Request, res: Response) => {
    try {
      if (loomaPayPlatform.hasConfiguredAdminAccount()) {
        return res.status(409).json({
          error: 'An administrator account has already been configured. Please sign in.',
        });
      }
      const { fullName, email, password, phone, countryCode, adminPasscode } = req.body || {};
      if (!verifyConfiguredAdminPasscode(adminPasscode)) {
        return res.status(401).json({
          error: 'A valid administrator access passcode is required to initialize the admin account.',
        });
      }
      const result = loomaPayPlatform.bootstrapInitialAdminAccount({
        fullName: String(fullName || ''),
        email: String(email || ''),
        password: String(password || ''),
        phone: typeof phone === 'string' ? phone : undefined,
        countryCode: typeof countryCode === 'string' ? countryCode : undefined,
      });
      const snapshot = loomaPayPlatform.runAsUser(result.user.id, () =>
        loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: false })
      );
      setSessionCookie(res, result.token);
      return res.status(201).json({
        token: result.token,
        user: result.user,
        snapshot,
      });
    } catch (err: any) {
      const status = err instanceof AdminAuthError ? err.statusCode : 400;
      return res.status(status).json({ error: err?.message || 'Unable to initialize administrator account.' });
    }
  });

  // ============================================================================
  // UNIFIED PLATFORM SNAPSHOT & SPECIFICATION REST ENDPOINTS (Section 16)
  // ============================================================================
  app.get('/v1/platform/snapshot', (req: Request, res: Response) => {
    if (!(req as any).authUser) {
      return res.status(401).json({ error: 'Authentication required. Please sign in or create an account.' });
    }
    try {
      res.json(getSnapshotForRequest(req));
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to load platform snapshot' });
    }
  });

  app.get('/v1/me', (req: Request, res: Response) => {
    if (!(req as any).authUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const { user } = loomaPayPlatform.getCurrentUser();
    res.json(user);
  });

  app.post('/v1/auth/switch-user', (req: Request, res: Response) => {
    try {
      const { userId } = req.body;
      if (!userId) {
        return res.status(400).json({ error: 'userId is required to switch Looma Auth session.' });
      }
      const switched = loomaPayPlatform.switchActiveUser(String(userId));
      res.json({ ...switched, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/v1/financial-profile', (_req: Request, res: Response) => {
    const { financialProfile } = loomaPayPlatform.getCurrentUser();
    res.json(financialProfile);
  });

  app.get('/v1/kyc/status', (_req: Request, res: Response) => {
    const { user, financialProfile } = loomaPayPlatform.getCurrentUser();
    res.json({
      userId: user.id,
      socialVerifiedBadge: user.socialVerifiedBadge,
      financialKycStatus: financialProfile.kycStatus,
      financialKycTier: financialProfile.kycTier,
      note: 'A Looma Social verification badge never counts as financial KYC verification.',
    });
  });

  app.post('/v1/kyc/submit', (req: Request, res: Response) => {
    try {
      const { requestedTier, idDocumentType, idDocumentNumber, tinNumber } = req.body;
      if (!idDocumentType || !idDocumentNumber) {
        return res.status(400).json({ error: 'Document type and identification number are required.' });
      }
      const kycCase = loomaPayPlatform.submitKycCase({
        requestedTier: requestedTier || 'TIER_2',
        idDocumentType,
        idDocumentNumber,
        tinNumber,
      });
      res.status(201).json({ kycCase, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/v1/kyb/status', (_req: Request, res: Response) => {
    try {
      const snap = loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: true });
      const business = snap.businesses[0] || null;
      res.json({
        businessId: business?.id || null,
        legalName: business?.legalEntityName || null,
        registrationNumber: business?.registrationNumber || null,
        kybStatus: business?.kybStatus || 'UNVERIFIED',
        cases: snap.kybCases || [],
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/kyb/submit', (req: Request, res: Response) => {
    try {
      const {
        businessId,
        legalName,
        registrationNumber,
        taxId,
        entityType,
        countryCode,
        registeredAddress,
        beneficialOwnerName,
        beneficialOwnerOwnershipPct,
        beneficialOwnerIdNumber,
        incorporationDocumentRef,
        websiteUrl,
      } = req.body || {};
      const kybCase = loomaPayPlatform.submitKybCase({
        businessId,
        legalName: String(legalName || ''),
        registrationNumber: String(registrationNumber || ''),
        taxId: String(taxId || ''),
        entityType: String(entityType || ''),
        countryCode: String(countryCode || ''),
        registeredAddress: String(registeredAddress || ''),
        beneficialOwnerName: String(beneficialOwnerName || ''),
        beneficialOwnerOwnershipPct: Number(beneficialOwnerOwnershipPct),
        beneficialOwnerIdNumber: String(beneficialOwnerIdNumber || ''),
        incorporationDocumentRef: incorporationDocumentRef ? String(incorporationDocumentRef) : undefined,
        websiteUrl: websiteUrl ? String(websiteUrl) : undefined,
      });
      res.status(201).json({ kybCase, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // ACCOUNTS
  app.get('/v1/accounts', (_req: Request, res: Response) => {
    res.json(loomaPayPlatform.listAccounts());
  });

  app.post('/v1/accounts', (req: Request, res: Response) => {
    try {
      const { ownerType, accountType, currency, label } = req.body;
      const targetOwnerType = ownerType || 'USER';
      if (targetOwnerType === 'BUSINESS' && !requireAccountType(req, res, 'BUSINESS')) return;
      if (targetOwnerType === 'USER' && !requireAccountType(req, res, 'PERSONAL')) return;
      if (!label || !currency) {
        return res.status(400).json({ error: 'Account label and currency are required.' });
      }
      const account = loomaPayPlatform.createNewAccount({
        ownerType: targetOwnerType,
        accountType: accountType || (targetOwnerType === 'BUSINESS' ? 'MERCHANT' : 'PERSONAL'),
        currency,
        label,
      });
      res.status(201).json({ account, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/v1/accounts/:id', (req: Request, res: Response) => {
    try {
      res.json(loomaPayPlatform.getAccount(String(req.params.id)));
    } catch (err: any) {
      res.status(404).json({ error: err.message });
    }
  });

  app.patch('/v1/accounts/:id', (req: Request, res: Response) => {
    try {
      const { label } = req.body || {};
      if (!label || typeof label !== 'string') {
        return res.status(400).json({ error: 'Account name is required.' });
      }
      const account = loomaPayPlatform.updateAccountLabel(String(req.params.id), label);
      res.json({ account, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/v1/accounts/:id', (req: Request, res: Response) => {
    try {
      loomaPayPlatform.closeAccount(String(req.params.id));
      res.json({ deleted: true, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/v1/accounts/:id/balance', (req: Request, res: Response) => {
    try {
      const acc = loomaPayPlatform.getAccount(String(req.params.id));
      res.json(acc.balance);
    } catch (err: any) {
      res.status(404).json({ error: err.message });
    }
  });

  app.get('/v1/accounts/:id/transactions', (req: Request, res: Response) => {
    const accountId = String(req.params.id);
    const snap = getSnapshotForRequest(req);
    const txs = snap.transactions.filter(
      (t) => t.sourceAccountId === accountId || t.destinationAccountId === accountId
    );
    res.json(txs);
  });

  app.get('/v1/accounts/:id/statement', (req: Request, res: Response) => {
    try {
      const accountId = String(req.params.id);
      const acc = loomaPayPlatform.getAccount(accountId);
      const snap = getSnapshotForRequest(req);
      const transactions = snap.transactions.filter(
        (t) => t.sourceAccountId === accountId || t.destinationAccountId === accountId
      );
      res.json({
        account: acc,
        balance: acc.balance,
        transactions,
        generatedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      res.status(404).json({ error: err.message });
    }
  });

  // SIMULATED WALLET DEPOSIT
  app.post('/v1/accounts/:id/deposit', (req: Request, res: Response) => {
    try {
      const { amountDisplay, channel, description, idempotencyKey } = req.body;
      const acc = loomaPayPlatform.getAccount(String(req.params.id));
      const parsed = parseDisplayAmountToMinor(String(amountDisplay || ''), acc.currency);
      const tx = loomaPayPlatform.postDepositInternal({
        accountId: acc.id,
        amountMinor: parsed.amountMinor,
        currency: acc.currency,
        channel: channel || 'MTN_MOMO_GH',
        description: description || `Simulated Wallet Deposit (${channel || 'MTN MoMo'})`,
        idempotencyKey: idempotencyKey || `dep-${Date.now()}-${Math.random()}`,
      });
      res.status(201).json({ transaction: tx, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // LOOMA CONNECT RECIPIENT DIRECTORY SEARCH (Safe public contact info only)
  app.get('/v1/looma-connect/search', (req: Request, res: Response) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '';
      const currencyParam = typeof req.query.currency === 'string' ? req.query.currency : undefined;
      const currency = currencyParam && isSupportedCurrency(currencyParam) ? currencyParam : undefined;
      const recipients = loomaPayPlatform.searchLoomaConnectRecipients({ query: q, currency });
      res.json({ recipients });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // TRANSFERS (Looma Connect by Email/Name or Account, Mobile Money, Bank)
  app.post('/v1/transfers', async (req: Request, res: Response) => {
    try {
      const {
        senderAccountId,
        recipientAccountId,
        recipientQuery,
        transferChannel,
        recipientLabel,
        recipientIdentifier,
        currency,
        amountDisplay,
        description,
        idempotencyKey,
        providerId: explicitProviderId,
      } = req.body;

      const channel = transferChannel || 'INTERNAL_LEDGER';
      if (!senderAccountId || !amountDisplay) {
        return res.status(400).json({ error: 'Sender account and amount are required.' });
      }
      if (channel === 'INTERNAL_LEDGER') {
        if (!recipientAccountId && !(typeof recipientQuery === 'string' && recipientQuery.trim())) {
          return res
            .status(400)
            .json({ error: 'Enter a Looma Connect recipient email or name.' });
        }
      } else if (!recipientLabel || !String(recipientLabel).trim()) {
        return res.status(400).json({ error: 'Recipient name is required.' });
      }

      const sender = loomaPayPlatform.getAccount(senderAccountId);
      const curr: CurrencyCode = isSupportedCurrency(currency) ? currency : sender.currency;
      const parsed = parseDisplayAmountToMinor(String(amountDisplay), curr);
      const effectiveIdempotencyKey = idempotencyKey || `trf-${Date.now()}`;
      const effectiveIdentifier =
        recipientIdentifier || recipientQuery || recipientAccountId || 'EXT-RECIPIENT';

      // Pre-validate sender ledger available balance before invoking any external disbursement rail
      const senderBal = loomaPayPlatform.ledger.getAccountBalance(sender.ledgerAccountId);
      if (senderBal.availableBalanceMinor < parsed.amountMinor) {
        return res.status(400).json({
          error: `Insufficient available funds in ${sender.label} for this transfer.`,
        });
      }

      let connectorExecution = { executed: false, providerId: null as string | null };
      if (channel === 'MOBILE_MONEY' || channel === 'BANK_TRANSFER') {
        const resolvedProviderId = resolveProviderIdForTransferOrPayout({
          channelOrType: channel,
          recipientIdentifier: effectiveIdentifier,
          recipientLabel: typeof recipientLabel === 'string' ? recipientLabel : '',
          explicitProviderId: typeof explicitProviderId === 'string' ? explicitProviderId : null,
        });
        connectorExecution = await executeConfiguredDisbursement({
          registry: getConnectorRegistry(),
          providerId: resolvedProviderId,
          amountNumber: Number(parsed.amountMinor) / 100,
          currency: curr,
          recipientIdentifier: effectiveIdentifier,
          recipientName: typeof recipientLabel === 'string' ? recipientLabel.trim() : undefined,
          referenceId: effectiveIdempotencyKey,
          reason: typeof description === 'string' && description.trim() ? description.trim() : undefined,
        });
      }

      const tx = loomaPayPlatform.executeTransfer({
        senderAccountId,
        recipientAccountId: recipientAccountId || undefined,
        recipientQuery: typeof recipientQuery === 'string' ? recipientQuery.trim() : undefined,
        transferChannel: channel,
        recipientLabel: typeof recipientLabel === 'string' ? recipientLabel.trim() : '',
        recipientIdentifier: effectiveIdentifier,
        currency: curr,
        amountMinor: parsed.amountMinor,
        description: typeof description === 'string' ? description.trim() : '',
        idempotencyKey: effectiveIdempotencyKey,
      });
      if (connectorExecution.executed) {
        tx.isSimulated = false;
      }

      res.status(201).json({
        transaction: tx,
        connectorExecution,
        snapshot: getSnapshotForRequest(req),
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // ORDERS & SHOPPING CARTS (Business Account Only — Backend Pricing Resolution)
  app.get('/v1/orders', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    const snap = getSnapshotForRequest(req);
    res.json({ orders: snap.orders });
  });

  app.post('/v1/orders', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const activeBiz = loomaPayPlatform.getActiveBusiness();
      if (!activeBiz) {
        return res.status(403).json({ error: 'No active business profile found for this account.' });
      }
      const {
        orderReference,
        currency,
        items,
        taxDisplay,
        taxRateBps,
        discountDisplay,
        feeDisplay,
        description,
        customerName,
        customerEmail,
      } = req.body || {};

      const curr: CurrencyCode = isSupportedCurrency(currency)
        ? currency
        : (activeBiz.defaultCurrency as CurrencyCode);

      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Orders require at least one line item.' });
      }

      const parsedItems = items.map((item: any, idx: number) => {
        const qty = Number(item?.quantity);
        const unitPrice = parseDisplayAmountToMinor(String(item?.unitPriceDisplay ?? ''), curr);
        return {
          id: typeof item?.id === 'string' ? item.id : `item_${idx + 1}`,
          name: String(item?.name || ''),
          quantity: qty,
          unitPriceMinor: unitPrice.amountMinor,
          sku: typeof item?.sku === 'string' ? item.sku : undefined,
        };
      });

      const taxMinor =
        typeof taxDisplay === 'string' && taxDisplay.trim()
          ? parseDisplayAmountToMinor(taxDisplay, curr).amountMinor
          : undefined;
      const discountMinor =
        typeof discountDisplay === 'string' && discountDisplay.trim()
          ? parseDisplayAmountToMinor(discountDisplay, curr).amountMinor
          : undefined;
      const feeMinor =
        typeof feeDisplay === 'string' && feeDisplay.trim()
          ? parseDisplayAmountToMinor(feeDisplay, curr).amountMinor
          : undefined;

      const order = loomaPayPlatform.createMerchantOrder({
        merchantBusinessId: activeBiz.id,
        orderReference: typeof orderReference === 'string' ? orderReference : undefined,
        currency: curr,
        items: parsedItems,
        taxMinor,
        taxRateBps: typeof taxRateBps === 'number' ? taxRateBps : undefined,
        discountMinor,
        feeMinor,
        description: String(description || ''),
        customerName: typeof customerName === 'string' ? customerName : undefined,
        customerEmail: typeof customerEmail === 'string' ? customerEmail : undefined,
      });

      res.status(201).json({ order, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/v1/carts', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    const snap = getSnapshotForRequest(req);
    res.json({ carts: snap.carts });
  });

  app.post('/v1/carts', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const activeBiz = loomaPayPlatform.getActiveBusiness();
      if (!activeBiz) {
        return res.status(403).json({ error: 'No active business profile found for this account.' });
      }
      const {
        label,
        currency,
        items,
        taxDisplay,
        taxRateBps,
        discountDisplay,
        feeDisplay,
        customerName,
        customerEmail,
      } = req.body || {};

      const curr: CurrencyCode = isSupportedCurrency(currency)
        ? currency
        : (activeBiz.defaultCurrency as CurrencyCode);

      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Shopping cart requires at least one item.' });
      }

      const parsedItems = items.map((item: any, idx: number) => {
        const qty = Number(item?.quantity);
        const unitPrice = parseDisplayAmountToMinor(String(item?.unitPriceDisplay ?? ''), curr);
        return {
          id: typeof item?.id === 'string' ? item.id : `item_${idx + 1}`,
          name: String(item?.name || ''),
          quantity: qty,
          unitPriceMinor: unitPrice.amountMinor,
          sku: typeof item?.sku === 'string' ? item.sku : undefined,
        };
      });

      const taxMinor =
        typeof taxDisplay === 'string' && taxDisplay.trim()
          ? parseDisplayAmountToMinor(taxDisplay, curr).amountMinor
          : undefined;
      const discountMinor =
        typeof discountDisplay === 'string' && discountDisplay.trim()
          ? parseDisplayAmountToMinor(discountDisplay, curr).amountMinor
          : undefined;
      const feeMinor =
        typeof feeDisplay === 'string' && feeDisplay.trim()
          ? parseDisplayAmountToMinor(feeDisplay, curr).amountMinor
          : undefined;

      const cart = loomaPayPlatform.createShoppingCart({
        merchantBusinessId: activeBiz.id,
        label: String(label || 'Shopping Cart'),
        currency: curr,
        items: parsedItems,
        taxMinor,
        taxRateBps: typeof taxRateBps === 'number' ? taxRateBps : undefined,
        discountMinor,
        feeMinor,
        customerName: typeof customerName === 'string' ? customerName : undefined,
        customerEmail: typeof customerEmail === 'string' ? customerEmail : undefined,
      });

      res.status(201).json({ cart, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // CHECKOUT & PAYMENT INTENTS (Business Account Only)
  app.post('/v1/payment-intents', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const {
        checkoutMode,
        orderId,
        cartId,
        productId,
        cartItems,
        taxDisplay,
        taxRateBps,
        discountDisplay,
        feeDisplay,
        orderReference,
        linkedInvoiceNumber,
        customBrandName,
        brandIcon,
        brandAccentColor,
        currency,
        amountDisplay,
        minAmountDisplay,
        maxAmountDisplay,
        description,
        customerName,
        customerEmail,
        customerPhone,
        successUrl,
        cancelUrl,
        expiresInMinutes,
        expiresAt,
        dynamicAmount,
      } = req.body || {};
      const activeBiz = loomaPayPlatform.getActiveBusiness();
      if (!activeBiz) {
        return res.status(403).json({ error: 'No active business profile found for this account.' });
      }

      if (currency !== undefined && currency !== '' && !isSupportedCurrency(currency)) {
        return res.status(400).json({ error: `Unsupported currency: ${currency}` });
      }

      const explicitCurrency: CurrencyCode | undefined = isSupportedCurrency(currency) ? currency : undefined;
      const fallbackBizCurrency = activeBiz.defaultCurrency as CurrencyCode;

      const resolvedModeInput =
        dynamicAmount === true ? 'CUSTOMER_ENTERS_AMOUNT' : checkoutMode;

      if (resolvedModeInput !== undefined && resolvedModeInput !== 'FIXED_AMOUNT' && resolvedModeInput !== 'CUSTOMER_ENTERS_AMOUNT') {
        return res.status(400).json({ error: 'Invalid checkoutMode. Must be FIXED_AMOUNT or CUSTOMER_ENTERS_AMOUNT.' });
      }

      const cleanSuccessUrl = typeof successUrl === 'string' ? successUrl : undefined;
      const cleanCancelUrl = typeof cancelUrl === 'string' ? cancelUrl : undefined;
      const cleanCustomerPhone = typeof customerPhone === 'string' ? customerPhone : undefined;
      const parsedExpiresInMinutes =
        expiresInMinutes !== undefined && expiresInMinutes !== '' && Number.isFinite(Number(expiresInMinutes))
          ? Number(expiresInMinutes)
          : undefined;
      const cleanExpiresAt = typeof expiresAt === 'string' ? expiresAt : undefined;

      // If a productId is supplied, resolve pricing & currency strictly from the backend product record.
      if (typeof productId === 'string' && productId.trim()) {
        const intent = loomaPayPlatform.createPaymentIntent({
          merchantBusinessId: activeBiz.id,
          checkoutMode: checkoutMode === 'CUSTOMER_ENTERS_AMOUNT' ? 'CUSTOMER_ENTERS_AMOUNT' : 'FIXED_AMOUNT',
          productId: productId.trim(),
          currency: explicitCurrency,
          linkedInvoiceNumber: typeof linkedInvoiceNumber === 'string' ? linkedInvoiceNumber.trim() : undefined,
          customBrandName: typeof customBrandName === 'string' ? customBrandName.trim() : undefined,
          brandIcon: typeof brandIcon === 'string' ? brandIcon.trim() : undefined,
          brandAccentColor: typeof brandAccentColor === 'string' ? brandAccentColor.trim() : undefined,
          description: typeof description === 'string' ? description : undefined,
          customerName: typeof customerName === 'string' ? customerName : undefined,
          customerEmail: typeof customerEmail === 'string' ? customerEmail : undefined,
          customerPhone: cleanCustomerPhone,
          successUrl: cleanSuccessUrl,
          cancelUrl: cleanCancelUrl,
          expiresInMinutes: parsedExpiresInMinutes,
          expiresAt: cleanExpiresAt,
        });
        return res.status(201).json({ intent, snapshot: getSnapshotForRequest(req) });
      }

      // If an orderId or cartId is supplied, DO NOT trust any frontend amountDisplay/amountMinor;
      // the backend retrieves or computes the authoritative amount and inherits currency.
      if (typeof orderId === 'string' && orderId.trim()) {
        const intent = loomaPayPlatform.createPaymentIntent({
          merchantBusinessId: activeBiz.id,
          checkoutMode: checkoutMode === 'CUSTOMER_ENTERS_AMOUNT' ? 'CUSTOMER_ENTERS_AMOUNT' : 'FIXED_AMOUNT',
          orderId: orderId.trim(),
          currency: explicitCurrency,
          linkedInvoiceNumber: typeof linkedInvoiceNumber === 'string' ? linkedInvoiceNumber.trim() : undefined,
          customBrandName: typeof customBrandName === 'string' ? customBrandName.trim() : undefined,
          brandIcon: typeof brandIcon === 'string' ? brandIcon.trim() : undefined,
          brandAccentColor: typeof brandAccentColor === 'string' ? brandAccentColor.trim() : undefined,
          description: typeof description === 'string' ? description : undefined,
          customerName: typeof customerName === 'string' ? customerName : undefined,
          customerEmail: typeof customerEmail === 'string' ? customerEmail : undefined,
          customerPhone: cleanCustomerPhone,
          successUrl: cleanSuccessUrl,
          cancelUrl: cleanCancelUrl,
          expiresInMinutes: parsedExpiresInMinutes,
          expiresAt: cleanExpiresAt,
        });
        return res.status(201).json({ intent, snapshot: getSnapshotForRequest(req) });
      }

      if (typeof cartId === 'string' && cartId.trim()) {
        const intent = loomaPayPlatform.createPaymentIntent({
          merchantBusinessId: activeBiz.id,
          checkoutMode: checkoutMode === 'CUSTOMER_ENTERS_AMOUNT' ? 'CUSTOMER_ENTERS_AMOUNT' : 'FIXED_AMOUNT',
          cartId: cartId.trim(),
          currency: explicitCurrency,
          linkedInvoiceNumber: typeof linkedInvoiceNumber === 'string' ? linkedInvoiceNumber.trim() : undefined,
          customBrandName: typeof customBrandName === 'string' ? customBrandName.trim() : undefined,
          brandIcon: typeof brandIcon === 'string' ? brandIcon.trim() : undefined,
          brandAccentColor: typeof brandAccentColor === 'string' ? brandAccentColor.trim() : undefined,
          description: typeof description === 'string' ? description : undefined,
          customerName: typeof customerName === 'string' ? customerName : undefined,
          customerEmail: typeof customerEmail === 'string' ? customerEmail : undefined,
          customerPhone: cleanCustomerPhone,
          successUrl: cleanSuccessUrl,
          cancelUrl: cleanCancelUrl,
          expiresInMinutes: parsedExpiresInMinutes,
          expiresAt: cleanExpiresAt,
        });
        return res.status(201).json({ intent, snapshot: getSnapshotForRequest(req) });
      }

      if (Array.isArray(cartItems) && cartItems.length > 0) {
        const curr = explicitCurrency || fallbackBizCurrency;
        const parsedCartItems = cartItems.map((item: any, idx: number) => ({
          id: typeof item?.id === 'string' ? item.id : `item_${idx + 1}`,
          name: String(item?.name || ''),
          quantity: Number(item?.quantity),
          unitPriceMinor: parseDisplayAmountToMinor(String(item?.unitPriceDisplay ?? ''), curr).amountMinor,
          sku: typeof item?.sku === 'string' ? item.sku : undefined,
        }));
        const taxMinor =
          typeof taxDisplay === 'string' && taxDisplay.trim()
            ? parseDisplayAmountToMinor(taxDisplay, curr).amountMinor
            : undefined;
        const discountMinor =
          typeof discountDisplay === 'string' && discountDisplay.trim()
            ? parseDisplayAmountToMinor(discountDisplay, curr).amountMinor
            : undefined;
        const feeMinor =
          typeof feeDisplay === 'string' && feeDisplay.trim()
            ? parseDisplayAmountToMinor(feeDisplay, curr).amountMinor
            : undefined;

        const intent = loomaPayPlatform.createPaymentIntent({
          merchantBusinessId: activeBiz.id,
          checkoutMode: checkoutMode === 'CUSTOMER_ENTERS_AMOUNT' ? 'CUSTOMER_ENTERS_AMOUNT' : 'FIXED_AMOUNT',
          cartItems: parsedCartItems,
          taxMinor,
          taxRateBps: typeof taxRateBps === 'number' ? taxRateBps : undefined,
          discountMinor,
          feeMinor,
          currency: curr,
          orderReference: typeof orderReference === 'string' ? orderReference.trim() : '',
          linkedInvoiceNumber: typeof linkedInvoiceNumber === 'string' ? linkedInvoiceNumber.trim() : undefined,
          customBrandName: typeof customBrandName === 'string' ? customBrandName.trim() : undefined,
          brandIcon: typeof brandIcon === 'string' ? brandIcon.trim() : undefined,
          brandAccentColor: typeof brandAccentColor === 'string' ? brandAccentColor.trim() : undefined,
          description: typeof description === 'string' ? description : undefined,
          customerName: typeof customerName === 'string' ? customerName : undefined,
          customerEmail: typeof customerEmail === 'string' ? customerEmail : undefined,
          customerPhone: cleanCustomerPhone,
          successUrl: cleanSuccessUrl,
          cancelUrl: cleanCancelUrl,
          expiresInMinutes: parsedExpiresInMinutes,
          expiresAt: cleanExpiresAt,
        });
        return res.status(201).json({ intent, snapshot: getSnapshotForRequest(req) });
      }

      const curr = explicitCurrency || fallbackBizCurrency;

      if (resolvedModeInput === 'CUSTOMER_ENTERS_AMOUNT') {
        const minAmountMinor =
          typeof minAmountDisplay === 'string' && minAmountDisplay.trim()
            ? parseDisplayAmountToMinor(minAmountDisplay, curr).amountMinor
            : undefined;
        const maxAmountMinor =
          typeof maxAmountDisplay === 'string' && maxAmountDisplay.trim()
            ? parseDisplayAmountToMinor(maxAmountDisplay, curr).amountMinor
            : undefined;

        const intent = loomaPayPlatform.createPaymentIntent({
          merchantBusinessId: activeBiz.id,
          checkoutMode: 'CUSTOMER_ENTERS_AMOUNT',
          currency: curr,
          minAmountMinor,
          maxAmountMinor,
          orderReference: typeof orderReference === 'string' ? orderReference.trim() : '',
          linkedInvoiceNumber: typeof linkedInvoiceNumber === 'string' ? linkedInvoiceNumber.trim() : undefined,
          customBrandName: typeof customBrandName === 'string' ? customBrandName.trim() : undefined,
          brandIcon: typeof brandIcon === 'string' ? brandIcon.trim() : undefined,
          brandAccentColor: typeof brandAccentColor === 'string' ? brandAccentColor.trim() : undefined,
          description: typeof description === 'string' && description.trim() ? description.trim() : 'Open Payment Request',
          customerName: typeof customerName === 'string' ? customerName : undefined,
          customerEmail: typeof customerEmail === 'string' ? customerEmail : undefined,
          customerPhone: cleanCustomerPhone,
          successUrl: cleanSuccessUrl,
          cancelUrl: cleanCancelUrl,
          expiresInMinutes: parsedExpiresInMinutes,
          expiresAt: cleanExpiresAt,
        });
        return res.status(201).json({ intent, snapshot: getSnapshotForRequest(req) });
      }

      // FIXED_AMOUNT manual entry
      if (typeof amountDisplay !== 'string' || !amountDisplay.trim()) {
        return res.status(400).json({
          error: 'Amount is required for fixed-amount checkouts unless linked to an order, shopping cart, or set to Customer Enters Amount.',
        });
      }
      const parsed = parseDisplayAmountToMinor(amountDisplay, curr);
      const intent = loomaPayPlatform.createPaymentIntent({
        merchantBusinessId: activeBiz.id,
        checkoutMode: 'FIXED_AMOUNT',
        orderReference: typeof orderReference === 'string' ? orderReference.trim() : '',
        linkedInvoiceNumber: typeof linkedInvoiceNumber === 'string' ? linkedInvoiceNumber.trim() : undefined,
        customBrandName: typeof customBrandName === 'string' ? customBrandName.trim() : undefined,
        brandIcon: typeof brandIcon === 'string' ? brandIcon.trim() : undefined,
        brandAccentColor: typeof brandAccentColor === 'string' ? brandAccentColor.trim() : undefined,
        currency: curr,
        amountMinor: parsed.amountMinor,
        description: description || 'Looma Checkout Order',
        customerName: typeof customerName === 'string' ? customerName : undefined,
        customerEmail: typeof customerEmail === 'string' ? customerEmail : undefined,
        customerPhone: cleanCustomerPhone,
        successUrl: cleanSuccessUrl,
        cancelUrl: cleanCancelUrl,
        expiresInMinutes: parsedExpiresInMinutes,
        expiresAt: cleanExpiresAt,
      });
      res.status(201).json({ intent, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/v1/payment-intents/:id', (req: Request, res: Response) => {
    try {
      const intentId = String(req.params.id);
      const { intent } = loomaPayPlatform.assertCanManagePaymentIntent(intentId);
      res.json({ intent });
    } catch (err: any) {
      res.status(404).json({ error: err.message || 'Payment intent not found.' });
    }
  });

  app.post('/v1/payment-intents/:id/confirm', (req: Request, res: Response) => {
    try {
      const intentId = String(req.params.id);
      const { intent } = loomaPayPlatform.assertCanManagePaymentIntent(intentId);
      const { paymentMethod, payerIdentifier, simulateOutcome, customerAmountDisplay, amountDisplay, amountMinor } = req.body || {};

      let customerAmountMinor: bigint | undefined;
      const rawAmountInput = customerAmountDisplay ?? amountDisplay;
      if (intent.checkoutMode === 'FIXED_AMOUNT') {
        if (rawAmountInput !== undefined || amountMinor !== undefined) {
          return res.status(400).json({ error: 'Fixed checkout amounts cannot be modified.' });
        }
      } else if (simulateOutcome !== 'FAIL') {
        if (typeof rawAmountInput === 'string' && rawAmountInput.trim()) {
          customerAmountMinor = parseDisplayAmountToMinor(rawAmountInput, intent.currency).amountMinor;
        } else {
          return res.status(400).json({ error: `Enter a payment amount in ${intent.currency}.` });
        }
      }

      const result = loomaPayPlatform.confirmPaymentIntent({
        paymentIntentId: intentId,
        paymentMethod: paymentMethod || 'MTN_MOMO_GH',
        payerIdentifier: payerIdentifier || '+233 24 891 4402',
        customerAmountMinor,
        simulateOutcome: simulateOutcome || 'SUCCEED',
      });
      res.json({ ...result, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch('/v1/payment-intents/:id', (req: Request, res: Response) => {
    try {
      const {
        checkoutMode,
        orderReference,
        linkedInvoiceNumber,
        customBrandName,
        brandIcon,
        brandAccentColor,
        description,
        customerName,
        customerEmail,
        customerPhone,
        successUrl,
        cancelUrl,
        expiresInMinutes,
        expiresAt,
        amountDisplay,
        minAmountDisplay,
        maxAmountDisplay,
        currency,
      } = req.body || {};

      const existingIntent = loomaPayPlatform.getPaymentIntentById(String(req.params.id));
      if (!existingIntent) {
        return res.status(404).json({ error: 'Checkout form not found.' });
      }
      if (currency !== undefined && currency !== '' && currency !== existingIntent.currency) {
        return res.status(400).json({
          error: `Checkout currency (${existingIntent.currency}) cannot be changed after creation.`,
        });
      }

      let amountMinor: bigint | undefined;
      if (typeof amountDisplay === 'string' && amountDisplay.trim().length > 0) {
        amountMinor = parseDisplayAmountToMinor(amountDisplay, existingIntent.currency).amountMinor;
      }
      let minAmountMinor: bigint | undefined;
      if (typeof minAmountDisplay === 'string' && minAmountDisplay.trim().length > 0) {
        minAmountMinor = parseDisplayAmountToMinor(minAmountDisplay, existingIntent.currency).amountMinor;
      }
      let maxAmountMinor: bigint | undefined;
      if (typeof maxAmountDisplay === 'string' && maxAmountDisplay.trim().length > 0) {
        maxAmountMinor = parseDisplayAmountToMinor(maxAmountDisplay, existingIntent.currency).amountMinor;
      }

      const intent = loomaPayPlatform.updatePaymentIntent({
        paymentIntentId: String(req.params.id),
        checkoutMode:
          checkoutMode === 'CUSTOMER_ENTERS_AMOUNT' || checkoutMode === 'FIXED_AMOUNT'
            ? checkoutMode
            : undefined,
        orderReference: typeof orderReference === 'string' ? orderReference : undefined,
        linkedInvoiceNumber: typeof linkedInvoiceNumber === 'string' ? linkedInvoiceNumber : undefined,
        customBrandName: typeof customBrandName === 'string' ? customBrandName : undefined,
        brandIcon: typeof brandIcon === 'string' ? brandIcon : undefined,
        brandAccentColor: typeof brandAccentColor === 'string' ? brandAccentColor : undefined,
        description: typeof description === 'string' ? description : undefined,
        customerName: typeof customerName === 'string' ? customerName : undefined,
        customerEmail: typeof customerEmail === 'string' ? customerEmail : undefined,
        customerPhone: typeof customerPhone === 'string' ? customerPhone : undefined,
        successUrl: typeof successUrl === 'string' ? successUrl : undefined,
        cancelUrl: typeof cancelUrl === 'string' ? cancelUrl : undefined,
        expiresInMinutes:
          expiresInMinutes !== undefined && expiresInMinutes !== '' && Number.isFinite(Number(expiresInMinutes))
            ? Number(expiresInMinutes)
            : undefined,
        expiresAt: typeof expiresAt === 'string' ? expiresAt : undefined,
        amountMinor,
        minAmountMinor,
        maxAmountMinor,
      });
      res.json({ intent, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/payment-intents/:id/expire', (req: Request, res: Response) => {
    try {
      const intent = loomaPayPlatform.expirePaymentIntent(String(req.params.id));
      res.json({ intent, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/v1/payment-intents/:id', (req: Request, res: Response) => {
    try {
      loomaPayPlatform.deletePaymentIntent(String(req.params.id));
      res.json({ deleted: true, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      const isProtected = typeof err?.message === 'string' && /cannot be deleted/i.test(err.message);
      res.status(isProtected ? 403 : 400).json({ error: err.message });
    }
  });

  app.post('/v1/payment-links', (req: Request, res: Response) => {
    try {
      const { ownerType, destinationAccountId, title, description, customBrandName, currency, amountDisplay } = req.body;
      const targetOwnerType = ownerType || 'BUSINESS';
      if (targetOwnerType === 'BUSINESS' && !requireAccountType(req, res, 'BUSINESS')) return;
      if (targetOwnerType === 'PERSONAL' && !requireAccountType(req, res, 'PERSONAL')) return;
      if (!title || !amountDisplay || !destinationAccountId) {
        return res.status(400).json({ error: 'Title, destination account, and amount are required.' });
      }
      const acc = loomaPayPlatform.getAccount(destinationAccountId);
      const curr: CurrencyCode = isSupportedCurrency(currency) ? currency : acc.currency;
      const parsed = parseDisplayAmountToMinor(String(amountDisplay), curr);

      const link = loomaPayPlatform.createPaymentLink({
        ownerType: targetOwnerType,
        destinationAccountId,
        title,
        description: description || title,
        customBrandName: typeof customBrandName === 'string' ? customBrandName : undefined,
        currency: curr,
        amountMinor: parsed.amountMinor,
      });
      res.status(201).json({ link, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch('/v1/payment-links/:id', (req: Request, res: Response) => {
    try {
      const { title, description, customBrandName, amountDisplay, currency, active } = req.body || {};
      let amountMinor: bigint | undefined;
      if (typeof amountDisplay === 'string' && amountDisplay.trim().length > 0) {
        const snap = getSnapshotForRequest(req);
        const existing = snap.paymentLinks.find((l) => l.id === String(req.params.id));
        if (!existing) {
          return res.status(404).json({ error: 'Payment link not found.' });
        }
        const curr: CurrencyCode = isSupportedCurrency(currency)
          ? currency
          : (existing.currency as CurrencyCode);
        amountMinor = parseDisplayAmountToMinor(amountDisplay, curr).amountMinor;
      }
      const link = loomaPayPlatform.updatePaymentLink({
        linkId: String(req.params.id),
        title: typeof title === 'string' ? title : undefined,
        description: typeof description === 'string' ? description : undefined,
        customBrandName: typeof customBrandName === 'string' ? customBrandName : undefined,
        amountMinor,
        active: typeof active === 'boolean' ? active : undefined,
      });
      res.json({ link, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/v1/payment-links/:id', (req: Request, res: Response) => {
    try {
      loomaPayPlatform.deletePaymentLink(String(req.params.id));
      res.json({ deleted: true, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // ============================================================================
  // PUBLIC HOSTED CHECKOUT & PAYMENT LINK ROUTES (Safe Public Projections Only)
  // ============================================================================
  const ALLOWED_HOSTED_PAYMENT_METHODS = new Set([
    'MTN_MOMO_GH',
    'TELECEL_CASH_GH',
    'CARD_3DS',
    'LOOMA_WALLET',
  ]);

  app.get('/v1/public/pay/:slug', (req: Request, res: Response) => {
    const link = loomaPayPlatform.getPublicPaymentLinkBySlug(String(req.params.slug || ''));
    if (!link) {
      return res.status(404).json({ error: 'Payment link not found.' });
    }
    return res.json({ link });
  });

  app.post('/v1/public/pay/:slug/complete', (req: Request, res: Response) => {
    try {
      const existing = loomaPayPlatform.getPublicPaymentLinkBySlug(String(req.params.slug || ''));
      if (!existing) {
        return res.status(404).json({ error: 'Payment link not found.' });
      }
      if (!existing.active) {
        return res.status(400).json({ error: 'This payment link is currently paused.' });
      }

      const payerName = String(req.body?.payerName || '').trim().slice(0, 80);
      const rawMethod = String(req.body?.paymentMethod || 'MTN_MOMO_GH').trim();
      const paymentMethod = ALLOWED_HOSTED_PAYMENT_METHODS.has(rawMethod) ? rawMethod : 'MTN_MOMO_GH';
      if (!payerName) {
        return res.status(400).json({ error: 'Enter your full name to complete payment.' });
      }

      const result = loomaPayPlatform.collectPaymentLink({
        linkId: existing.id,
        payerName,
        paymentMethod,
      });

      const updatedPublicLink = loomaPayPlatform.getPublicPaymentLinkBySlug(existing.id);
      return res.status(201).json({
        link: updatedPublicLink,
        receipt: {
          reference: result.transaction.reference,
          formattedAmount: result.transaction.formattedAmount,
          currency: result.transaction.currency,
          payerName,
          paymentMethod,
          recipientName: existing.ownerName,
          title: existing.title,
          paidAt: result.transaction.createdAt,
          status: result.transaction.status,
        },
      });
    } catch (err: any) {
      return res.status(400).json({ error: err.message || 'Payment could not be completed.' });
    }
  });

  app.get('/v1/public/checkout/:id', (req: Request, res: Response) => {
    const intent = loomaPayPlatform.getPublicPaymentIntentById(String(req.params.id || ''));
    if (!intent) {
      return res.status(404).json({ error: 'Checkout form not found.' });
    }
    const defaultPort = process.env.PORT || '3000';
    const envPublicUrl = (process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const proto = rawProto === 'https' ? 'https' : 'http';
    const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || `localhost:${defaultPort}`)
      .split(',')[0]
      .trim();
    const safeHost = /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(rawHost) ? rawHost : `localhost:${defaultPort}`;
    const origin =
      envPublicUrl && !envPublicUrl.includes('localhost') && !envPublicUrl.includes('127.0.0.1')
        ? envPublicUrl
        : `${proto}://${safeHost}`;
    const platformIconUrl = `${origin}/looma-logo.svg`;
    const resolvedLogoUrl = intent.customLogoUrl
      ? intent.customLogoUrl.startsWith('/')
        ? `${origin}${intent.customLogoUrl}`
        : intent.customLogoUrl
      : platformIconUrl;
    return res.json({
      intent: {
        ...intent,
        customLogoUrl: resolvedLogoUrl,
        logoUrl: resolvedLogoUrl,
        logo_url: resolvedLogoUrl,
        iconUrl: platformIconUrl,
        icon_url: platformIconUrl,
      },
      logoUrl: resolvedLogoUrl,
      iconUrl: platformIconUrl,
    });
  });

  app.post('/v1/public/checkout/:id/complete', async (req: Request, res: Response) => {
    try {
      const requestedId = String(req.params.id || '');
      let existing = loomaPayPlatform.getPublicPaymentIntentById(requestedId);
      if (!existing) {
        return res.status(404).json({ error: 'Checkout form not found.' });
      }
      if (existing.status === 'SUCCEEDED') {
        return res.status(400).json({ error: 'This checkout form has already been paid.' });
      }
      if (existing.status === 'CANCELLED') {
        return res.status(400).json({ error: 'This checkout form was cancelled.' });
      }

      const isSkipCustomerForm =
        existing.checkoutSource === 'looma_commerce' || existing.skipCustomerForm === true;

      let payerName = '';
      let receiptEmail: string | undefined;
      let customerPhone: string | undefined;
      let shippingAddress: CheckoutAddress | undefined;
      let billingAddress: CheckoutAddress | undefined;
      let note: string | undefined;
      let companyTaxId: string | undefined;

      if (isSkipCustomerForm) {
        const persistedExistingName = existing.customerName?.trim() || '';
        const persistedExistingEmail = existing.customerEmail?.trim() || '';
        const missing: string[] = [];
        if (!persistedExistingName) missing.push('customerName');
        if (!persistedExistingEmail) missing.push('customerEmail');
        if (missing.length > 0) {
          return res.status(400).json({
            error: `Missing required customer field${missing.length > 1 ? 's' : ''} (${missing.join(', ')}) on ${
              existing.checkoutSource === 'looma_commerce' ? 'looma_commerce' : 'skipCustomerForm'
            } checkout session.`,
          });
        }
        payerName = persistedExistingName.slice(0, 120);
        receiptEmail = persistedExistingEmail.slice(0, 120);
        customerPhone = existing.customerPhone?.trim().slice(0, 40) || undefined;
        shippingAddress = existing.shippingAddress;
        billingAddress = existing.billingAddress;
        note = existing.note;
      } else {
        const rawBodyName =
          typeof req.body?.payerName === 'string' && req.body.payerName.trim()
            ? req.body.payerName
            : typeof req.body?.customerName === 'string' && req.body.customerName.trim()
            ? req.body.customerName
            : existing.customerName || '';
        payerName = String(rawBodyName).trim().slice(0, 120);

        const rawBodyEmail =
          typeof req.body?.receiptEmail === 'string' && req.body.receiptEmail.trim()
            ? req.body.receiptEmail
            : typeof req.body?.customerEmail === 'string' && req.body.customerEmail.trim()
            ? req.body.customerEmail
            : typeof req.body?.email === 'string' && req.body.email.trim()
            ? req.body.email
            : existing.customerEmail;
        receiptEmail = sanitizeGatewayEmail(rawBodyEmail);

        const rawBodyPhone =
          typeof req.body?.customerPhone === 'string' && req.body.customerPhone.trim()
            ? req.body.customerPhone
            : existing.customerPhone;
        customerPhone =
          typeof rawBodyPhone === 'string' && rawBodyPhone.trim()
            ? rawBodyPhone.trim().slice(0, 40)
            : undefined;

        if (req.body?.shippingAddress && typeof req.body.shippingAddress === 'object') {
          shippingAddress = sanitizeCheckoutAddress(req.body.shippingAddress, 'shippingAddress');
        } else {
          shippingAddress = existing.shippingAddress;
        }
        if (req.body?.billingAddress && typeof req.body.billingAddress === 'object') {
          billingAddress = sanitizeCheckoutAddress(req.body.billingAddress, 'billingAddress');
        } else {
          billingAddress = existing.billingAddress;
        }
        const rawNote =
          typeof req.body?.note === 'string' && req.body.note.trim()
            ? req.body.note
            : typeof req.body?.orderNote === 'string' && req.body.orderNote.trim()
            ? req.body.orderNote
            : existing.note;
        note = typeof rawNote === 'string' && rawNote.trim() ? rawNote.trim().slice(0, 500) : undefined;

        const rawCompanyTaxId =
          typeof req.body?.companyTaxId === 'string' && req.body.companyTaxId.trim()
            ? req.body.companyTaxId.trim().slice(0, 120)
            : undefined;
        companyTaxId = rawCompanyTaxId;

        const requiredFields = Array.isArray(existing.checkoutCustomerFields)
          ? existing.checkoutCustomerFields
          : [];
        if (requiredFields.includes('FULL_NAME') && !payerName) {
          return res.status(400).json({ error: 'Enter your full name to complete checkout.' });
        }
        if (requiredFields.includes('EMAIL') && !receiptEmail) {
          return res.status(400).json({ error: 'Enter a valid email address to complete checkout.' });
        }
        if (requiredFields.includes('PHONE') && !customerPhone) {
          return res.status(400).json({ error: 'Enter your contact phone number to complete checkout.' });
        }
      }

      const payerIdentifier = String(req.body?.payerIdentifier || '').trim().slice(0, 80);
      const rawMethod =
        typeof req.body?.paymentMethod === 'string' ? req.body.paymentMethod.trim() : '';
      const defaultMethod = existing.supportedPaymentMethods?.[0] || 'MTN_MOMO_GH';
      if (rawMethod && !ALLOWED_HOSTED_PAYMENT_METHODS.has(rawMethod)) {
        return res.status(400).json({ error: `Unsupported payment method: ${rawMethod}` });
      }
      const paymentMethod = (
        rawMethod || defaultMethod
      ) as 'MTN_MOMO_GH' | 'TELECEL_CASH_GH' | 'CARD_3DS' | 'LOOMA_WALLET';

      if (!payerIdentifier) {
        return res.status(400).json({ error: 'Enter a phone number, card reference, or Looma handle.' });
      }

      const rawCustomerAmount = req.body?.customerAmountDisplay ?? req.body?.amountDisplay;
      let customerAmountMinor: bigint | undefined;

      // If this checkout is a product-linked checkout (/checkout/prod_... or /checkout/preview linked to a product)
      // or an unlinked 0.00 preview where the customer entered a test amount, dynamically create a real PaymentIntent
      // so the payment settles cleanly without throwing a 0.00 preview error.
      const isDirectRecord = Boolean(loomaPayPlatform.getPaymentIntentById(existing.id));
      if (!isDirectRecord || existing.id === 'preview' || existing.amountMinor === '0') {
        const snap = loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: false });
        const targetBiz =
          snap.businesses.find((b) =>
            existing?.productId
              ? snap.products.some((p) => p.id === existing?.productId && p.merchantBusinessId === b.id)
              : (b.checkoutBrandName || b.displayName) === existing?.merchantName
          ) || snap.businesses[0];

        if (!targetBiz) {
          return res.status(400).json({ error: 'Merchant business not found for checkout.' });
        }

        if (existing.productId) {
          const createdFromProduct = loomaPayPlatform.createDeveloperProductCheckout({
            businessId: targetBiz.id,
            productId: existing.productId,
            customerName: payerName || undefined,
            customerEmail: receiptEmail,
          });
          existing = loomaPayPlatform.getPublicPaymentIntentById(createdFromProduct.id) || existing;
        } else if (typeof rawCustomerAmount === 'string' && rawCustomerAmount.trim()) {
          const parsedMinor = parseDisplayAmountToMinor(
            rawCustomerAmount,
            existing.currency as CurrencyCode
          ).amountMinor;
          const createdDynamic = loomaPayPlatform.createDeveloperCheckoutForm({
            businessId: targetBiz.id,
            currency: existing.currency as CurrencyCode,
            amountMinor: parsedMinor,
            description: existing.description || `${existing.merchantName} Hosted Checkout`,
            customerName: payerName || undefined,
            customerEmail: receiptEmail,
          });
          existing = loomaPayPlatform.getPublicPaymentIntentById(createdDynamic.id) || existing;
        } else {
          return res.status(400).json({
            error:
              'Link a subscription/product to this checkout form or enter a payment amount above 0.00 to process a live payment.',
          });
        }
      } else {
        // Security check for existing session: prevent customers from modifying fixed checkout amounts
        if (existing.checkoutMode === 'FIXED_AMOUNT') {
          if (rawCustomerAmount !== undefined || req.body?.amountMinor !== undefined) {
            return res.status(400).json({
              error: 'Fixed checkout amounts cannot be modified by the customer.',
            });
          }
        } else {
          if (typeof rawCustomerAmount !== 'string' || !rawCustomerAmount.trim()) {
            return res.status(400).json({
              error: `Enter a payment amount in ${existing.currency} to complete checkout.`,
            });
          }
          customerAmountMinor = parseDisplayAmountToMinor(
            rawCustomerAmount,
            existing.currency as CurrencyCode
          ).amountMinor;
        }
      }

      const bearerTok = extractBearerToken(req);
      const cookieTok = extractSessionCookie(req);
      const sessionUser =
        (bearerTok ? loomaPayPlatform.verifySessionToken(bearerTok) : null) ||
        (cookieTok ? loomaPayPlatform.verifySessionToken(cookieTok) : null);

      const resolvedCheckoutProviderId = resolveProviderIdForCheckout({
        paymentMethod,
        payerIdentifier,
        explicitProviderId: typeof req.body?.providerId === 'string' ? req.body.providerId : null,
      });
      const finalAmountMinor = customerAmountMinor ?? BigInt(existing.amountMinor || '0');
      const connectorExecution = await executeConfiguredCheckoutCollect({
        registry: getConnectorRegistry(),
        providerId: resolvedCheckoutProviderId,
        amountNumber: Number(finalAmountMinor) / 100,
        currency: existing.currency,
        payerIdentifier,
        referenceId: existing.id,
        description: existing.description || `${existing.merchantName} Hosted Checkout`,
        callbackUrl: existing.callbackRedirectUrl || existing.successUrl,
        successUrl: existing.successUrl,
      });

      // CRITICAL FINANCIAL RULE (Section 4.3): A live provider response of "pending" / "processing"
      // must NEVER be treated as SUCCEEDED and must NEVER credit merchant wallets until a verified
      // provider webhook or authoritative provider status confirmation arrives.
      if (
        connectorExecution.executed &&
        connectorExecution.status !== 'succeeded' &&
        connectorExecution.status !== 'completed'
      ) {
        const pendingIntent = loomaPayPlatform.markPaymentIntentPendingProvider({
          paymentIntentId: existing.id,
          providerId: connectorExecution.providerId || resolvedCheckoutProviderId || 'external_provider',
          providerTransactionId: connectorExecution.providerTransactionId,
          providerRawStatus: connectorExecution.rawStatus || connectorExecution.status || 'pending',
          checkoutUrl: connectorExecution.checkoutUrl,
          paymentMethod,
          customerAmountMinor,
          customerName: payerName || undefined,
          customerEmail: receiptEmail,
          customerPhone,
        });
        const updatedPublicPending = loomaPayPlatform.getPublicPaymentIntentById(pendingIntent.id);
        return res.status(202).json({
          pendingConfirmation: true,
          status: pendingIntent.status,
          intent: updatedPublicPending,
          reference: pendingIntent.gatewayReference || pendingIntent.orderReference || pendingIntent.id,
          connectorExecution,
          checkoutUrl: connectorExecution.checkoutUrl || null,
          message:
            'Payment initiated with external provider and is awaiting verified asynchronous confirmation. Merchant funds have not been credited yet.',
        });
      }

      const confirmPayload = {
        paymentIntentId: existing.id,
        paymentMethod,
        payerIdentifier,
        customerAmountMinor,
        customerName: payerName || undefined,
        customerEmail: receiptEmail,
        customerPhone,
        shippingAddress,
        billingAddress,
        note,
        companyTaxId,
        simulateOutcome: 'SUCCEED' as const,
        useExternalClearing: !sessionUser,
      };
      const result = sessionUser
        ? loomaPayPlatform.runAsUser(sessionUser.id, () =>
            loomaPayPlatform.confirmPaymentIntent(confirmPayload)
          )
        : loomaPayPlatform.confirmPaymentIntent(confirmPayload);
      if (connectorExecution.executed) {
        result.intent.isSimulated = false;
        result.intent.providerId = connectorExecution.providerId || undefined;
        result.intent.providerTransactionId = connectorExecution.providerTransactionId || undefined;
        if (result.transaction) {
          result.transaction.isSimulated = false;
        }
      }

      const updatedPublicIntent = loomaPayPlatform.getPublicPaymentIntentById(existing.id);
      const canonicalReference =
        updatedPublicIntent?.reference ||
        result.intent.gatewayReference ||
        result.intent.orderReference ||
        result.transaction?.reference ||
        existing.id;
      const persistedName = result.intent.customerName || payerName || '';
      const persistedEmail = result.intent.customerEmail || receiptEmail || null;
      const persistedPhone = result.intent.customerPhone || customerPhone || null;
      return res.status(201).json({
        intent: updatedPublicIntent,
        reference: canonicalReference,
        connectorExecution,
        callbackRedirectUrl: updatedPublicIntent?.callbackRedirectUrl || updatedPublicIntent?.successUrl || null,
        receipt: {
          reference: canonicalReference,
          transactionId: result.transaction?.id || result.intent.transactionId || undefined,
          transactionReference: result.intent.transactionReference,
          orderReference: result.intent.orderReference || result.intent.generatedInvoiceNumber || existing.id,
          invoiceNumber: result.intent.generatedInvoiceNumber,
          formattedAmount: result.transaction?.formattedAmount || result.intent.formattedAmount,
          currency: result.transaction?.currency || existing.currency,
          payerName: persistedName,
          customerName: persistedName || null,
          customerEmail: persistedEmail,
          customerPhone: persistedPhone,
          checkoutSource: result.intent.checkoutSource || 'external_checkout',
          customerIdentity: result.intent.customerIdentity || {
            model: 'guest_checkout',
            loomaUserId: null,
            customerId: null,
            businessProfileId: null,
          },
          paymentMethod,
          connectorExecution,
          recipientName: existing.merchantName,
          title: existing.description,
          paidAt: result.transaction?.createdAt || new Date().toISOString(),
          status: result.transaction?.status || result.intent.status,
          callbackRedirectUrl: updatedPublicIntent?.callbackRedirectUrl || updatedPublicIntent?.successUrl || undefined,
        },
      });
    } catch (err: any) {
      return res.status(400).json({ error: err.message || 'Checkout could not be completed.' });
    }
  });

  // REFUNDS & REVERSALS (Business Account Only)
  app.post('/v1/businesses/:id/refunds', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const { transactionId, reason } = req.body;
      if (!transactionId || !reason) {
        return res.status(400).json({ error: 'Transaction ID and refund reason are required.' });
      }
      const refundTx = loomaPayPlatform.refundOrReverseTransaction({
        transactionId,
        reason,
      });
      res.status(201).json({ refundTransaction: refundTx, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // PAYOUTS & DUAL APPROVAL (Business Account Only)
  app.post('/v1/businesses/:id/payouts', async (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const {
        sourceAccountId,
        destinationType,
        destinationProvider,
        destinationAccountMasked,
        destinationName,
        amountDisplay,
        providerId: explicitProviderId,
      } = req.body;
      const cleanProvider = typeof destinationProvider === 'string' ? destinationProvider.trim() : '';
      const cleanDestAccount =
        typeof destinationAccountMasked === 'string' ? destinationAccountMasked.trim() : '';
      const cleanDestName = typeof destinationName === 'string' ? destinationName.trim() : '';

      if (!sourceAccountId || !amountDisplay || !cleanDestName || !cleanProvider || !cleanDestAccount) {
        return res.status(400).json({
          error: 'Source account, destination bank or mobile money provider, account/wallet number, recipient name, and amount are required.',
        });
      }
      const acc = loomaPayPlatform.getAccount(sourceAccountId);
      const parsed = parseDisplayAmountToMinor(String(amountDisplay), acc.currency);
      const normalizedDestType = destinationType === 'MOBILE_MONEY' ? 'MOBILE_MONEY' : 'BANK_ACCOUNT';

      // Pre-validate available ledger balance and check dual-control threshold before external disbursement
      const sourceBal = loomaPayPlatform.ledger.getAccountBalance(acc.ledgerAccountId);
      if (sourceBal.availableBalanceMinor < parsed.amountMinor) {
        return res.status(400).json({
          error: `Insufficient available balance in ${acc.label} for payout.`,
        });
      }
      const activeBiz = loomaPayPlatform.getActiveBusiness();
      const requiresDualApproval =
        acc.ownerType === 'BUSINESS' &&
        activeBiz !== undefined &&
        parsed.amountMinor >= BigInt(activeBiz.dualApprovalThresholdMinor);

      const resolvedProviderId = resolveProviderIdForTransferOrPayout({
        channelOrType: normalizedDestType,
        recipientIdentifier: cleanDestAccount,
        recipientLabel: cleanDestName,
        destinationProvider: cleanProvider,
        explicitProviderId: typeof explicitProviderId === 'string' ? explicitProviderId : null,
      });

      let connectorExecution = { executed: false, providerId: resolvedProviderId };
      if (!requiresDualApproval) {
        connectorExecution = await executeConfiguredDisbursement({
          registry: getConnectorRegistry(),
          providerId: resolvedProviderId,
          amountNumber: Number(parsed.amountMinor) / 100,
          currency: acc.currency,
          recipientIdentifier: cleanDestAccount,
          recipientName: cleanDestName,
          referenceId: `po-${Date.now()}`,
          reason: `Business Payout to ${cleanDestName}`,
        });
      }

      const payout = loomaPayPlatform.initiatePayout({
        sourceAccountId,
        destinationType: normalizedDestType,
        destinationProvider: cleanProvider,
        destinationAccountMasked: cleanDestAccount,
        destinationName: cleanDestName,
        amountMinor: parsed.amountMinor,
      });
      if (connectorExecution.executed) {
        payout.isSimulated = false;
      }
      res.status(201).json({
        payout,
        connectorExecution,
        snapshot: getSnapshotForRequest(req),
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/payouts/:id/approve', async (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const payoutId = String(req.params.id);
      const snapBefore = getSnapshotForRequest(req);
      const pendingPayout = snapBefore.payouts.find((p) => p.id === payoutId);
      let connectorExecution = { executed: false, providerId: null as string | null };

      if (pendingPayout && pendingPayout.status === 'PENDING_APPROVAL') {
        const resolvedProviderId = resolveProviderIdForTransferOrPayout({
          channelOrType: pendingPayout.destinationType,
          recipientIdentifier: pendingPayout.destinationAccountMasked,
          recipientLabel: pendingPayout.destinationName,
          destinationProvider: pendingPayout.destinationProvider,
          explicitProviderId: typeof req.body?.providerId === 'string' ? req.body.providerId : null,
        });
        connectorExecution = await executeConfiguredDisbursement({
          registry: getConnectorRegistry(),
          providerId: resolvedProviderId,
          amountNumber: Number(BigInt(pendingPayout.amountMinor)) / 100,
          currency: pendingPayout.currency,
          recipientIdentifier: pendingPayout.destinationAccountMasked,
          recipientName: pendingPayout.destinationName,
          referenceId: payoutId,
          reason: `Dual-Approved Business Payout ${payoutId}`,
        });
      }

      const payout = loomaPayPlatform.approveDualControlPayout(payoutId);
      if (connectorExecution.executed) {
        payout.isSimulated = false;
      }
      res.json({ payout, connectorExecution, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // CREATORS
  app.get('/v1/creators/earnings', (_req: Request, res: Response) => {
    const snap = loomaPayPlatform.getFullPlatformSnapshot();
    res.json({ earnings: snap.creatorEarnings, tiers: snap.creatorTiers });
  });

  app.post('/v1/creators/tips', (req: Request, res: Response) => {
    try {
      const { supporterName, amountDisplay, message, sourceType } = req.body;
      if (!supporterName || !amountDisplay) {
        return res.status(400).json({ error: 'Supporter name and amount are required.' });
      }
      const parsed = parseDisplayAmountToMinor(String(amountDisplay), 'GHS');
      const earning = loomaPayPlatform.recordCreatorEarning({
        sourceType: sourceType || 'TIP',
        supporterName,
        currency: 'GHS',
        grossMinor: parsed.amountMinor,
        message,
        idempotencyKey: `crt-${Date.now()}`,
      });
      res.status(201).json({ earning, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // DEVELOPERS
  app.post('/v1/developers/apps', (req: Request, res: Response) => {
    try {
      const { name, description } = req.body;
      if (!name) return res.status(400).json({ error: 'Application name is required.' });
      const devApp = loomaPayPlatform.createDeveloperApp({ name, description: description || '' });
      res.status(201).json({ app: devApp, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/developers/api-keys', (req: Request, res: Response) => {
    try {
      const { appId, scopes } = req.body;
      if (!appId) return res.status(400).json({ error: 'Application ID is required.' });
      const result = loomaPayPlatform.generateApiKey({
        appId,
        scopes: scopes || ['payment_intents:write', 'payment_intents:read', 'webhooks:read'],
      });
      res.status(201).json({ ...result, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/developers/webhooks', (req: Request, res: Response) => {
    try {
      const { appId, url, subscribedEvents } = req.body;
      if (!appId || !url) return res.status(400).json({ error: 'App ID and HTTPS webhook URL are required.' });
      const endpoint = loomaPayPlatform.registerWebhookEndpoint({
        appId,
        url,
        subscribedEvents: subscribedEvents || ['payment.succeeded', 'transfer.completed', 'refund.completed'],
      });
      res.status(201).json({ endpoint, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // LINKED PAYMENT & SETTLEMENT METHODS (No CVV stored — Rule #11)
  // Personal accounts may link cards, banks, and mobile money.
  // Business accounts may only link settlement bank accounts and mobile money wallets.
  app.post('/v1/payment-methods', (req: Request, res: Response) => {
    try {
      const authUser = (req as any).authUser;
      const { methodType, provider, providerId, label, identifierLast4, currency, expiry, cvv, dialPrefix, bankRail } = req.body || {};
      if (cvv !== undefined && String(cvv).trim().length > 0) {
        return res.status(400).json({ error: 'Card security codes (CVV) must never be submitted or stored.' });
      }
      const resolvedMethodType = methodType || 'MOBILE_MONEY';
      const businessValidationError = validateBusinessSettlementMethodType(
        authUser?.accountType,
        String(resolvedMethodType)
      );
      if (businessValidationError) {
        return res.status(400).json({ error: businessValidationError });
      }
      if (!provider || !label || !identifierLast4) {
        return res.status(400).json({ error: 'Provider, nickname, and account or phone details are required.' });
      }
      const cleanDialPrefix =
        typeof dialPrefix === 'string' && /^\+[0-9]{1,4}$/.test(dialPrefix.trim())
          ? dialPrefix.trim()
          : undefined;
      const cleanBankRail =
        typeof bankRail === 'string' && /^[A-Z0-9_]{2,16}$/.test(bankRail.trim().toUpperCase())
          ? bankRail.trim().toUpperCase()
          : undefined;
      const curr: CurrencyCode = isSupportedCurrency(currency) ? currency : 'GHS';
      const method = loomaPayPlatform.addPaymentMethod({
        methodType: resolvedMethodType,
        provider: String(provider),
        providerId: typeof providerId === 'string' ? providerId : undefined,
        label: String(label),
        identifierLast4: String(identifierLast4),
        currency: curr,
        expiry: typeof expiry === 'string' ? expiry : undefined,
        dialPrefix: cleanDialPrefix,
        bankRail: cleanBankRail,
      });
      res.status(201).json({ method, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/payment-methods/:id/default', (req: Request, res: Response) => {
    try {
      const method = loomaPayPlatform.setDefaultPaymentMethod(String(req.params.id));
      res.json({ method, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch('/v1/payment-methods/:id', (req: Request, res: Response) => {
    try {
      const { label, provider } = req.body || {};
      const method = loomaPayPlatform.updatePaymentMethod({
        methodId: String(req.params.id),
        label: typeof label === 'string' ? label : undefined,
        provider: typeof provider === 'string' ? provider : undefined,
      });
      res.json({ method, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/v1/payment-methods/:id', (req: Request, res: Response) => {
    try {
      loomaPayPlatform.removePaymentMethod(String(req.params.id));
      res.json({ deleted: true, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // PERSONAL SUBSCRIPTIONS & RECURRING MANDATES
  app.post('/v1/subscriptions', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'PERSONAL')) return;
    try {
      const { merchantName, planName, amountDisplay, interval, sourceAccountId } = req.body || {};
      if (!merchantName || !planName || !amountDisplay || !sourceAccountId) {
        return res.status(400).json({ error: 'Merchant, plan, amount, and wallet are required.' });
      }
      const acc = loomaPayPlatform.getAccount(String(sourceAccountId));
      const parsed = parseDisplayAmountToMinor(String(amountDisplay), acc.currency);
      const subscription = loomaPayPlatform.createSubscription({
        merchantName: String(merchantName),
        planName: String(planName),
        amountMinor: parsed.amountMinor,
        interval: interval === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY',
        sourceAccountId: acc.id,
      });
      res.status(201).json({ subscription, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch('/v1/subscriptions/:id', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'PERSONAL')) return;
    try {
      const { merchantName, planName, amountDisplay, interval } = req.body || {};
      let amountMinor: bigint | undefined;
      if (typeof amountDisplay === 'string' && amountDisplay.trim().length > 0) {
        const snap = getSnapshotForRequest(req);
        const existing = snap.subscriptions.find((s) => s.id === String(req.params.id));
        if (!existing) {
          return res.status(404).json({ error: 'Subscription not found.' });
        }
        const curr = existing.currency as CurrencyCode;
        amountMinor = parseDisplayAmountToMinor(amountDisplay, curr).amountMinor;
      }
      const subscription = loomaPayPlatform.updateSubscription({
        subscriptionId: String(req.params.id),
        merchantName: typeof merchantName === 'string' ? merchantName : undefined,
        planName: typeof planName === 'string' ? planName : undefined,
        amountMinor,
        interval: interval === 'ANNUAL' || interval === 'MONTHLY' ? interval : undefined,
      });
      res.json({ subscription, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/v1/subscriptions/:id', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'PERSONAL')) return;
    try {
      loomaPayPlatform.deleteSubscription(String(req.params.id));
      res.json({ deleted: true, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/subscriptions/:id/status', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'PERSONAL')) return;
    try {
      const { status } = req.body;
      if (!['ACTIVE', 'PAUSED', 'CANCELLED'].includes(status)) {
        return res.status(400).json({ error: 'Invalid subscription status.' });
      }
      const subscription = loomaPayPlatform.updateSubscriptionStatus(String(req.params.id), status);
      res.json({ subscription, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/subscriptions/:id/charge', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'PERSONAL')) return;
    try {
      const result = loomaPayPlatform.chargeSubscriptionCycle(String(req.params.id));
      res.status(201).json({ ...result, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/security/mfa', (req: Request, res: Response) => {
    try {
      const user = loomaPayPlatform.toggleUserMfa(Boolean(req.body.enabled));
      res.json({ user, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // PAYMENT LINK COLLECTION SIMULATION
  app.post('/v1/payment-links/:id/collect', (req: Request, res: Response) => {
    try {
      const { payerName, paymentMethod } = req.body;
      const result = loomaPayPlatform.collectPaymentLink({
        linkId: String(req.params.id),
        payerName: payerName || 'Sandbox Customer',
        paymentMethod: paymentMethod || 'MTN_MOMO_GH',
      });
      res.status(201).json({ ...result, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // PAYOUT REJECTION & BUSINESS TEAM INVITE (Business Account Only)
  app.post('/v1/payouts/:id/reject', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const payout = loomaPayPlatform.rejectDualControlPayout(
        String(req.params.id),
        String(req.body.reason || 'Rejected by Dual-Control Officer')
      );
      res.json({ payout, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/v1/payouts/:id', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      loomaPayPlatform.cancelPendingPayout(String(req.params.id));
      res.json({ deleted: true, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/businesses/:id/members', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const { fullName, email, role } = req.body;
      if (!fullName || !email || !role) {
        return res.status(400).json({ error: 'Full name, email, and role are required.' });
      }
      const business = loomaPayPlatform.inviteBusinessMember({
        businessId: String(req.params.id),
        fullName,
        email,
        role,
      });
      res.status(201).json({ business, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch('/v1/businesses/:id/members/:memberId', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const { role } = req.body || {};
      if (!['OWNER', 'ADMIN', 'FINANCE_STAFF', 'VIEWER'].includes(role)) {
        return res.status(400).json({ error: 'Invalid team role.' });
      }
      const business = loomaPayPlatform.updateBusinessMemberRole({
        businessId: String(req.params.id),
        memberId: String(req.params.memberId),
        role,
      });
      res.json({ business, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/v1/businesses/:id/members/:memberId', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const business = loomaPayPlatform.removeBusinessMember({
        businessId: String(req.params.id),
        memberId: String(req.params.memberId),
      });
      res.json({ business, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/businesses/:id/integrations', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const { name, description } = req.body || {};
      if (!name) return res.status(400).json({ error: 'Storefront name is required.' });
      const appRecord = loomaPayPlatform.createBusinessIntegration({
        businessId: String(req.params.id),
        name: String(name),
        description: String(description || ''),
      });
      res.status(201).json({ app: appRecord, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch('/v1/businesses/:id/integrations/:appId', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const { name, description } = req.body || {};
      const appRecord = loomaPayPlatform.updateBusinessIntegration({
        businessId: String(req.params.id),
        appId: String(req.params.appId),
        name: typeof name === 'string' ? name : undefined,
        description: typeof description === 'string' ? description : undefined,
      });
      res.json({ app: appRecord, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/v1/businesses/:id/integrations/:appId', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      loomaPayPlatform.deleteBusinessIntegration({
        businessId: String(req.params.id),
        appId: String(req.params.appId),
      });
      res.json({ deleted: true, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/personal/preferences', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'PERSONAL')) return;
    try {
      const { fullName, defaultCurrency, phone } = req.body;
      const result = loomaPayPlatform.updatePersonalPreferences({
        fullName: typeof fullName === 'string' ? fullName : undefined,
        defaultCurrency: isSupportedCurrency(defaultCurrency) ? defaultCurrency : undefined,
        phone: typeof phone === 'string' ? phone : undefined,
      });
      res.json({ ...result, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/businesses/onboarding', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const authUser = (req as any).authUser || loomaPayPlatform.getCurrentUser().user;
      const { businessName, industry, annualRevenue, employeeCount, websiteUrl, socialLinks } = req.body || {};
      const business = loomaPayPlatform.upsertBusinessOnboardingProfile({
        userId: authUser.id,
        onboarding: {
          businessName,
          industry,
          annualRevenue,
          employeeCount,
          websiteUrl,
          socialLinks,
        },
      });
      res.json({
        business,
        snapshot: getSnapshotForRequest(req),
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/businesses/:id/settings', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const {
        displayName,
        industry,
        annualRevenue,
        employeeCount,
        websiteUrl,
        socialLinks,
        checkoutBrandName,
        paymentLinkBrandName,
        checkoutIcon,
        checkoutAccentColor,
        customLogoUrl,
        showPoweredBy,
        poweredByLabel,
        contactPhone,
        contactEmail,
        billingAddress,
        defaultSuccessUrl,
        defaultCancelUrl,
        defaultExpiresInMinutes,
        supportedPaymentMethods,
        checkoutCustomerFields,
        mobileCheckoutLayout,
        defaultCheckoutProductId,
        payoutDestinationBank,
        payoutDestinationAccountMasked,
      } = req.body || {};
      const business = loomaPayPlatform.updateBusinessSettings({
        businessId: String(req.params.id),
        displayName,
        industry: typeof industry === 'string' ? industry : undefined,
        annualRevenue: typeof annualRevenue === 'string' ? annualRevenue : undefined,
        employeeCount: typeof employeeCount === 'string' ? employeeCount : undefined,
        websiteUrl: websiteUrl === null || typeof websiteUrl === 'string' ? websiteUrl : undefined,
        socialLinks: socialLinks !== undefined ? socialLinks : undefined,
        checkoutBrandName,
        paymentLinkBrandName,
        checkoutIcon,
        checkoutAccentColor,
        customLogoUrl: customLogoUrl === null || typeof customLogoUrl === 'string' ? customLogoUrl : undefined,
        showPoweredBy: typeof showPoweredBy === 'boolean' ? showPoweredBy : undefined,
        poweredByLabel: poweredByLabel === null || typeof poweredByLabel === 'string' ? poweredByLabel : undefined,
        contactPhone: contactPhone === null || typeof contactPhone === 'string' ? contactPhone : undefined,
        contactEmail: contactEmail === null || typeof contactEmail === 'string' ? contactEmail : undefined,
        billingAddress: billingAddress === null || typeof billingAddress === 'string' ? billingAddress : undefined,
        defaultSuccessUrl:
          defaultSuccessUrl === null || typeof defaultSuccessUrl === 'string' ? defaultSuccessUrl : undefined,
        defaultCancelUrl:
          defaultCancelUrl === null || typeof defaultCancelUrl === 'string' ? defaultCancelUrl : undefined,
        defaultExpiresInMinutes:
          defaultExpiresInMinutes !== undefined &&
          defaultExpiresInMinutes !== '' &&
          Number.isFinite(Number(defaultExpiresInMinutes))
            ? Number(defaultExpiresInMinutes)
            : undefined,
        supportedPaymentMethods: Array.isArray(supportedPaymentMethods)
          ? supportedPaymentMethods.map(String)
          : undefined,
        checkoutCustomerFields: Array.isArray(checkoutCustomerFields)
          ? checkoutCustomerFields.map(String)
          : undefined,
        mobileCheckoutLayout: typeof mobileCheckoutLayout === 'string' ? mobileCheckoutLayout : undefined,
        defaultCheckoutProductId:
          defaultCheckoutProductId === null || typeof defaultCheckoutProductId === 'string'
            ? defaultCheckoutProductId
            : undefined,
        payoutDestinationBank,
        payoutDestinationAccountMasked,
      });
      res.json({ business, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // BUSINESS CHECKOUT INTEGRATION WEBHOOKS (Create, Toggle, Rotate Secret, Test, Delete)
  app.post('/v1/businesses/:id/webhooks', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const bizId = String(req.params.id);
      const { url, subscribedEvents, signingSecret } = req.body || {};
      const result = loomaPayPlatform.createBusinessWebhookEndpoint({
        businessId: bizId,
        url: String(url || ''),
        subscribedEvents: Array.isArray(subscribedEvents) ? subscribedEvents.map(String) : undefined,
        signingSecret: typeof signingSecret === 'string' && signingSecret.trim() ? signingSecret.trim() : undefined,
      });
      res.status(201).json({ ...result, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/businesses/:id/webhooks/:endpointId/toggle', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const endpoint = loomaPayPlatform.toggleBusinessWebhookEndpoint({
        businessId: String(req.params.id),
        endpointId: String(req.params.endpointId),
      });
      res.json({ endpoint, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/businesses/:id/webhooks/:endpointId/rotate-secret', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const result = loomaPayPlatform.rotateBusinessWebhookSecret({
        businessId: String(req.params.id),
        endpointId: String(req.params.endpointId),
      });
      res.json({ ...result, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/businesses/:id/webhooks/:endpointId/test', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const delivery = loomaPayPlatform.sendBusinessTestWebhook({
        businessId: String(req.params.id),
        endpointId: String(req.params.endpointId),
        eventType: typeof req.body?.eventType === 'string' ? req.body.eventType : undefined,
      });
      res.status(201).json({ delivery, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/v1/businesses/:id/webhooks/:endpointId', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      loomaPayPlatform.deleteBusinessWebhookEndpoint({
        businessId: String(req.params.id),
        endpointId: String(req.params.endpointId),
      });
      res.json({ snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // BUSINESS API KEYS MANAGEMENT (Publishable + Secret + Encrypted Keys)
  app.post('/v1/businesses/:id/api-keys', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const { label, scopes } = req.body || {};
      const result = loomaPayPlatform.createBusinessApiKeyPair({
        businessId: String(req.params.id),
        label: String(label || ''),
        scopes: Array.isArray(scopes) ? scopes.map(String) : undefined,
      });
      res.status(201).json({ ...result, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/businesses/:id/api-keys/:keyId/rotate', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const result = loomaPayPlatform.rotateBusinessApiKeyPair({
        businessId: String(req.params.id),
        keyId: String(req.params.keyId),
      });
      res.json({ ...result, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/businesses/:id/api-keys/:keyId/revoke', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const key = loomaPayPlatform.revokeBusinessApiKey({
        businessId: String(req.params.id),
        keyId: String(req.params.keyId),
      });
      res.json({ key, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // BUSINESS OAUTH 2.0 & CONNECT MANAGEMENT (Full CRUD: List, Get, Create, Update, Rotate Secret, Delete)
  app.get('/v1/businesses/:id/oauth-clients', (req: Request, res: Response) => {
    if (!(req as any).authUser) {
      return res.status(401).json({ error: 'Please sign in to a Business account to view OAuth clients.' });
    }
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const clients = loomaPayPlatform.listOAuthConnectClients(String(req.params.id));
      res.json({ clients });
    } catch (err: any) {
      res.status(403).json({ error: err.message });
    }
  });

  app.get('/v1/businesses/:id/oauth-clients/:clientId', (req: Request, res: Response) => {
    if (!(req as any).authUser) {
      return res.status(401).json({ error: 'Please sign in to a Business account to view OAuth clients.' });
    }
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const client = loomaPayPlatform.getOAuthConnectClient(
        String(req.params.id),
        String(req.params.clientId)
      );
      if (!client) {
        return res.status(404).json({ error: 'OAuth client not found for this business.' });
      }
      res.json({ client });
    } catch (err: any) {
      res.status(403).json({ error: err.message });
    }
  });

  app.post('/v1/businesses/:id/oauth-clients', (req: Request, res: Response) => {
    if (!(req as any).authUser) {
      return res.status(401).json({ error: 'Please sign in to a Business account to manage OAuth clients.' });
    }
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const { name, description, websiteUrl, redirectUris, allowedScopes } = req.body || {};
      const parsedRedirects = Array.isArray(redirectUris)
        ? redirectUris.map(String)
        : typeof redirectUris === 'string'
        ? redirectUris
            .split(/[\n,]/)
            .map((u) => u.trim())
            .filter(Boolean)
        : [];
      const result = loomaPayPlatform.createOAuthConnectClient({
        businessId: String(req.params.id),
        name: String(name || ''),
        description: typeof description === 'string' ? description : undefined,
        websiteUrl: typeof websiteUrl === 'string' ? websiteUrl : undefined,
        redirectUris: parsedRedirects,
        allowedScopes: Array.isArray(allowedScopes) ? allowedScopes.map(String) : undefined,
      });
      res.status(201).json({ ...result, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch('/v1/businesses/:id/oauth-clients/:clientId', (req: Request, res: Response) => {
    if (!(req as any).authUser) {
      return res.status(401).json({ error: 'Please sign in to a Business account to update OAuth clients.' });
    }
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const { name, description, websiteUrl, redirectUris, allowedScopes, status } = req.body || {};
      const parsedRedirects =
        redirectUris === undefined
          ? undefined
          : Array.isArray(redirectUris)
          ? redirectUris.map(String)
          : typeof redirectUris === 'string'
          ? redirectUris
              .split(/[\n,]/)
              .map((u) => u.trim())
              .filter(Boolean)
          : [];
      const client = loomaPayPlatform.updateOAuthConnectClient({
        businessId: String(req.params.id),
        clientId: String(req.params.clientId),
        name: typeof name === 'string' ? name : undefined,
        description: typeof description === 'string' ? description : undefined,
        websiteUrl:
          websiteUrl === null || typeof websiteUrl === 'string' ? websiteUrl : undefined,
        redirectUris: parsedRedirects,
        allowedScopes: Array.isArray(allowedScopes) ? allowedScopes.map(String) : undefined,
        status: status === 'ACTIVE' || status === 'DISABLED' ? status : undefined,
      });
      res.json({ client, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/v1/businesses/:id/oauth-clients/:clientId', (req: Request, res: Response) => {
    if (!(req as any).authUser) {
      return res.status(401).json({ error: 'Please sign in to a Business account to remove OAuth clients.' });
    }
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      loomaPayPlatform.deleteOAuthConnectClient({
        businessId: String(req.params.id),
        clientId: String(req.params.clientId),
      });
      res.json({ deleted: true, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/businesses/:id/connect/connections/:connectionId/revoke', (req: Request, res: Response) => {
    if (!(req as any).authUser) {
      return res.status(401).json({ error: 'Please sign in to a Business account to manage connected platforms.' });
    }
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const connection = loomaPayPlatform.revokeBusinessOAuthConnection({
        businessId: String(req.params.id),
        connectionId: String(req.params.connectionId),
      });
      res.json({ connection, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // OAUTH 2.0 CONSENT CONTEXT & MERCHANT APPROVAL DECISION (/v1/oauth/authorize/* & /oauth/authorize/*)
  app.get(['/v1/oauth/authorize/context', '/oauth/authorize/context'], (req: Request, res: Response) => {
    try {
      const clientId = String(req.query.client_id || req.query.clientId || '');
      const redirectUri = String(req.query.redirect_uri || req.query.redirectUri || '');
      const responseType =
        typeof req.query.response_type === 'string'
          ? req.query.response_type
          : typeof req.query.responseType === 'string'
          ? req.query.responseType
          : 'code';
      const scope = typeof req.query.scope === 'string' ? req.query.scope : undefined;
      const state = typeof req.query.state === 'string' ? req.query.state : undefined;
      const codeChallenge =
        typeof req.query.code_challenge === 'string'
          ? req.query.code_challenge
          : typeof req.query.codeChallenge === 'string'
          ? req.query.codeChallenge
          : undefined;
      const codeChallengeMethod =
        typeof req.query.code_challenge_method === 'string'
          ? req.query.code_challenge_method
          : typeof req.query.codeChallengeMethod === 'string'
          ? req.query.codeChallengeMethod
          : undefined;

      const validated = loomaPayPlatform.validateOAuthAuthorizeRequest({
        clientId,
        redirectUri,
        responseType,
        scope,
        state,
        codeChallenge,
        codeChallengeMethod,
      });
      return res.json({ request: validated });
    } catch (err: any) {
      return res.status(400).json({ error: err.message || 'Invalid OAuth authorization request.' });
    }
  });

  app.post(['/v1/oauth/authorize/decision', '/oauth/authorize/decision'], (req: Request, res: Response) => {
    if (!(req as any).authUser) {
      return res.status(401).json({
        error: 'Please sign in with a Business / Merchant account before authorizing this connection.',
      });
    }
    if (!requireAccountType(req, res, 'BUSINESS')) return;

    try {
      const {
        decision,
        clientId,
        client_id,
        redirectUri,
        redirect_uri,
        responseType,
        response_type,
        scope,
        state,
        codeChallenge,
        code_challenge,
        codeChallengeMethod,
        code_challenge_method,
      } = req.body || {};

      const resolvedClientId = String(clientId || client_id || '');
      const resolvedRedirectUri = String(redirectUri || redirect_uri || '');
      const resolvedResponseType = String(responseType || response_type || 'code');

      if (decision === 'deny') {
        const denied = loomaPayPlatform.denyOAuthAuthorizeRequest({
          clientId: resolvedClientId,
          redirectUri: resolvedRedirectUri,
          responseType: resolvedResponseType,
          scope: typeof scope === 'string' ? scope : undefined,
          state: typeof state === 'string' ? state : undefined,
        });
        return res.json({ decision: 'deny', ...denied });
      }

      const approved = loomaPayPlatform.approveOAuthAuthorizeRequest({
        clientId: resolvedClientId,
        redirectUri: resolvedRedirectUri,
        responseType: resolvedResponseType,
        scope: typeof scope === 'string' ? scope : undefined,
        state: typeof state === 'string' ? state : undefined,
        codeChallenge:
          typeof codeChallenge === 'string'
            ? codeChallenge
            : typeof code_challenge === 'string'
            ? code_challenge
            : undefined,
        codeChallengeMethod:
          typeof codeChallengeMethod === 'string'
            ? codeChallengeMethod
            : typeof code_challenge_method === 'string'
            ? code_challenge_method
            : undefined,
      });

      return res.status(201).json({
        decision: 'approve',
        ...approved,
        snapshot: getSnapshotForRequest(req),
      });
    } catch (err: any) {
      return res.status(400).json({ error: err.message || 'Unable to process OAuth authorization decision.' });
    }
  });

  // BUSINESS PRODUCTS & SUBSCRIPTIONS CATALOG
  app.get('/v1/businesses/:id/products', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const bizId = String(req.params.id);
      const activeBiz = loomaPayPlatform.getActiveBusiness();
      if (!activeBiz || activeBiz.id !== bizId) {
        return res.status(403).json({ error: 'Access denied for this business product catalog.' });
      }
      const products = loomaPayPlatform.listBusinessProducts(bizId);
      res.json({ products });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/businesses/:id/products', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const bizId = String(req.params.id);
      const { productId, name, description, billingType, billingInterval, currency, priceDisplay } = req.body || {};
      const activeBiz = loomaPayPlatform.getActiveBusiness();
      const curr: CurrencyCode = isSupportedCurrency(currency)
        ? currency
        : ((activeBiz?.defaultCurrency as CurrencyCode) || 'USD');
      if (typeof priceDisplay !== 'string' || !priceDisplay.trim()) {
        return res.status(400).json({ error: 'Product price is required.' });
      }
      const parsed = parseDisplayAmountToMinor(priceDisplay, curr);
      const product = loomaPayPlatform.createMerchantProduct({
        businessId: bizId,
        productId: typeof productId === 'string' ? productId : undefined,
        name: String(name || ''),
        description: String(description || ''),
        billingType: billingType === 'ONE_TIME' ? 'ONE_TIME' : 'RECURRING',
        billingInterval: ['WEEKLY', 'MONTHLY', 'ANNUAL'].includes(billingInterval) ? billingInterval : undefined,
        currency: curr,
        unitAmountMinor: parsed.amountMinor,
      });
      res.status(201).json({ product, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch('/v1/businesses/:id/products/:productId', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const bizId = String(req.params.id);
      const productId = String(req.params.productId);
      const { name, description, billingType, billingInterval, priceDisplay, active } = req.body || {};
      const existing = loomaPayPlatform.listBusinessProducts(bizId).find((p) => p.id === productId);
      if (!existing) {
        return res.status(404).json({ error: 'Product not found.' });
      }
      let unitAmountMinor: bigint | undefined;
      if (typeof priceDisplay === 'string' && priceDisplay.trim()) {
        unitAmountMinor = parseDisplayAmountToMinor(priceDisplay, existing.currency).amountMinor;
      }
      const product = loomaPayPlatform.updateMerchantProduct({
        businessId: bizId,
        productId,
        name: typeof name === 'string' ? name : undefined,
        description: typeof description === 'string' ? description : undefined,
        billingType: billingType === 'ONE_TIME' || billingType === 'RECURRING' ? billingType : undefined,
        billingInterval: ['WEEKLY', 'MONTHLY', 'ANNUAL'].includes(billingInterval) ? billingInterval : undefined,
        unitAmountMinor,
        active: typeof active === 'boolean' ? active : undefined,
      });
      res.json({ product, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/v1/businesses/:id/products/:productId', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      loomaPayPlatform.deleteMerchantProduct({
        businessId: String(req.params.id),
        productId: String(req.params.productId),
      });
      res.json({ deleted: true, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // THIRD-PARTY DEVELOPER API (Authenticated by Publishable / Secret Key)
  app.get('/v1/developer/products/:productId', (req: Request, res: Response) => {
    const bearer = extractBearerToken(req);
    const pubHeader = req.headers['x-looma-publishable-key'];
    const token = bearer || (typeof pubHeader === 'string' ? pubHeader.trim() : '');
    if (!token) {
      return res.status(401).json({
        error: 'Provide an API key via Authorization: Bearer <secret_key> or X-Looma-Publishable-Key.',
      });
    }
    const auth = loomaPayPlatform.authenticateThirdPartyApiKey(token, 'PUBLISHABLE_OR_SECRET');
    if (!auth) {
      return res.status(401).json({ error: 'Invalid or revoked Looma Pay API key.' });
    }
    const product = loomaPayPlatform.getPublicProductById(String(req.params.productId), auth.businessId);
    if (!product) {
      return res.status(404).json({ error: 'Active product not found for this merchant API key.' });
    }
    return res.json({ product });
  });

  const handleCreateDeveloperCheckoutForm = (req: Request, res: Response) => {
    const bearer = extractBearerToken(req);
    if (!bearer) {
      return res.status(401).json({
        error: 'Secret key required: pass Authorization: Bearer lp_sec_... to create checkout forms.',
      });
    }
    const auth = loomaPayPlatform.authenticateThirdPartyApiKey(bearer, 'SECRET');
    if (!auth) {
      return res.status(401).json({ error: 'Invalid or revoked secret key.' });
    }
    try {
      const {
        productId,
        dynamicAmount,
        checkoutMode,
        amountDisplay,
        minAmountDisplay,
        maxAmountDisplay,
        currency,
        orderReference,
        description,
        customBrandName,
        customerName,
        customerEmail,
        customerPhone,
        linkedInvoiceNumber,
        successUrl,
        cancelUrl,
        expiresInMinutes,
        expiresAt,
      } = req.body || {};

      const isDynamic = dynamicAmount === true || checkoutMode === 'CUSTOMER_ENTERS_AMOUNT';
      const hasProduct = typeof productId === 'string' && productId.trim().length > 0;
      const hasAmount = typeof amountDisplay === 'string' && amountDisplay.trim().length > 0;
      if (!hasProduct && !isDynamic && !hasAmount) {
        return res.status(400).json({ error: 'Provide productId, amountDisplay, or dynamicAmount: true.' });
      }

      if (currency !== undefined && currency !== '' && !isSupportedCurrency(currency)) {
        return res.status(400).json({ error: `Unsupported currency: ${currency}` });
      }
      const explicitCurrency: CurrencyCode | undefined = isSupportedCurrency(currency) ? currency : undefined;

      const bizAcc = loomaPayPlatform.getBusinessProfileById(auth.businessId);
      const curr: CurrencyCode = explicitCurrency || bizAcc?.defaultCurrency || 'GHS';

      let amountMinor: bigint | undefined;
      if (!hasProduct && !isDynamic && hasAmount) {
        amountMinor = parseDisplayAmountToMinor(amountDisplay, curr).amountMinor;
      }
      const minAmountMinor =
        isDynamic && typeof minAmountDisplay === 'string' && minAmountDisplay.trim()
          ? parseDisplayAmountToMinor(minAmountDisplay, curr).amountMinor
          : undefined;
      const maxAmountMinor =
        isDynamic && typeof maxAmountDisplay === 'string' && maxAmountDisplay.trim()
          ? parseDisplayAmountToMinor(maxAmountDisplay, curr).amountMinor
          : undefined;

      const form = loomaPayPlatform.createDeveloperCheckoutForm({
        businessId: auth.businessId,
        productId: hasProduct ? productId.trim() : undefined,
        checkoutMode: isDynamic ? 'CUSTOMER_ENTERS_AMOUNT' : undefined,
        currency: explicitCurrency,
        amountMinor,
        minAmountMinor,
        maxAmountMinor,
        orderReference: typeof orderReference === 'string' ? orderReference : undefined,
        description: typeof description === 'string' ? description : undefined,
        customBrandName: typeof customBrandName === 'string' ? customBrandName : undefined,
        customerName: typeof customerName === 'string' ? customerName : undefined,
        customerEmail: typeof customerEmail === 'string' ? customerEmail : undefined,
        customerPhone: typeof customerPhone === 'string' ? customerPhone : undefined,
        linkedInvoiceNumber: typeof linkedInvoiceNumber === 'string' ? linkedInvoiceNumber : undefined,
        successUrl: typeof successUrl === 'string' ? successUrl : undefined,
        cancelUrl: typeof cancelUrl === 'string' ? cancelUrl : undefined,
        expiresInMinutes:
          expiresInMinutes !== undefined && expiresInMinutes !== '' && Number.isFinite(Number(expiresInMinutes))
            ? Number(expiresInMinutes)
            : undefined,
        expiresAt: typeof expiresAt === 'string' ? expiresAt : undefined,
      });

      const defaultPort = process.env.PORT || '3000';
      const envPublicUrl = (process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
      const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const proto = rawProto === 'https' ? 'https' : 'http';
      const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || `localhost:${defaultPort}`)
        .split(',')[0]
        .trim();
      const safeHost = /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(rawHost) ? rawHost : `localhost:${defaultPort}`;
      const origin =
        envPublicUrl && !envPublicUrl.includes('localhost') && !envPublicUrl.includes('127.0.0.1')
          ? envPublicUrl
          : `${proto}://${safeHost}`;
      const platformIconUrl = `${origin}/looma-logo.svg`;
      const resolvedLogoUrl = form.customLogoUrl
        ? form.customLogoUrl.startsWith('/')
          ? `${origin}${form.customLogoUrl}`
          : form.customLogoUrl
        : platformIconUrl;
      const enrichedForm = {
        ...form,
        customLogoUrl: resolvedLogoUrl,
        logoUrl: resolvedLogoUrl,
        logo_url: resolvedLogoUrl,
        iconUrl: platformIconUrl,
        icon_url: platformIconUrl,
      };

      return res.status(201).json({
        sessionId: form.id,
        checkoutForm: enrichedForm,
        session: enrichedForm,
        checkoutUrl: `/checkout/${form.id}`,
        embedUrl: `/checkout/${form.id}?embed=1`,
        logoUrl: resolvedLogoUrl,
        logo_url: resolvedLogoUrl,
        iconUrl: platformIconUrl,
        icon_url: platformIconUrl,
      });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  };

  app.post('/v1/developer/checkout-forms', handleCreateDeveloperCheckoutForm);
  app.post('/v1/developer/checkout-sessions', handleCreateDeveloperCheckoutForm);

  const handleGetDeveloperCheckoutSession = (req: Request, res: Response) => {
    const bearer = extractBearerToken(req);
    if (!bearer) {
      return res.status(401).json({
        error: 'Secret key required: pass Authorization: Bearer lp_sec_... to inspect checkout sessions.',
      });
    }
    const auth = loomaPayPlatform.authenticateThirdPartyApiKey(bearer, 'SECRET');
    if (!auth) {
      return res.status(401).json({ error: 'Invalid or revoked secret key.' });
    }
    const form = loomaPayPlatform.getDeveloperCheckoutForm(auth.businessId, String(req.params.id || ''));
    if (!form) {
      return res.status(404).json({ error: 'Checkout session not found for this merchant.' });
    }
    const origin = resolvePublicOrigin(req);
    const platformIconUrl = `${origin}/looma-logo.svg`;
    const resolvedLogoUrl = form.customLogoUrl
      ? form.customLogoUrl.startsWith('/')
        ? `${origin}${form.customLogoUrl}`
        : form.customLogoUrl
      : platformIconUrl;
    const enrichedForm = {
      ...form,
      customLogoUrl: resolvedLogoUrl,
      logoUrl: resolvedLogoUrl,
      logo_url: resolvedLogoUrl,
      iconUrl: platformIconUrl,
      icon_url: platformIconUrl,
    };
    return res.json({
      sessionId: form.id,
      session: enrichedForm,
      checkoutForm: enrichedForm,
      checkoutUrl: `/checkout/${form.id}`,
      embedUrl: `/checkout/${form.id}?embed=1`,
      logoUrl: resolvedLogoUrl,
      logo_url: resolvedLogoUrl,
      iconUrl: platformIconUrl,
      icon_url: platformIconUrl,
    });
  };

  app.get('/v1/developer/checkout-forms/:id', handleGetDeveloperCheckoutSession);
  app.get('/v1/developer/checkout-sessions/:id', handleGetDeveloperCheckoutSession);

  const handleDeleteDeveloperCheckoutSession = (req: Request, res: Response) => {
    const bearer = extractBearerToken(req);
    if (!bearer) {
      return res.status(401).json({
        error: 'Secret key required: pass Authorization: Bearer lp_sec_... to delete checkout sessions.',
      });
    }
    const auth = loomaPayPlatform.authenticateThirdPartyApiKey(bearer, 'SECRET');
    if (!auth) {
      return res.status(401).json({ error: 'Invalid or revoked secret key.' });
    }
    try {
      const deleted = loomaPayPlatform.deleteDeveloperCheckoutForm(
        auth.businessId,
        String(req.params.id || '')
      );
      if (!deleted) {
        return res.status(404).json({ error: 'Checkout session not found for this merchant.' });
      }
      return res.json({
        deleted: true,
        sessionId: deleted.id,
      });
    } catch (err: any) {
      const isProtected = typeof err?.message === 'string' && /cannot be deleted/i.test(err.message);
      return res.status(isProtected ? 403 : 400).json({ error: err.message });
    }
  };

  app.delete('/v1/developer/checkout-forms/:id', handleDeleteDeveloperCheckoutSession);
  app.delete('/v1/developer/checkout-sessions/:id', handleDeleteDeveloperCheckoutSession);

  app.get('/v1/developer/checkout-sessions', (req: Request, res: Response) => {
    const bearer = extractBearerToken(req);
    if (!bearer) {
      return res.status(401).json({
        error: 'Secret key required: pass Authorization: Bearer lp_sec_... to list checkout sessions.',
      });
    }
    const auth = loomaPayPlatform.authenticateThirdPartyApiKey(bearer, 'SECRET');
    if (!auth) {
      return res.status(401).json({ error: 'Invalid or revoked secret key.' });
    }
    const origin = resolvePublicOrigin(req);
    const platformIconUrl = `${origin}/looma-logo.svg`;
    const sessions = loomaPayPlatform.listDeveloperCheckoutSessions(auth.businessId, {
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined,
    });
    return res.json({
      iconUrl: platformIconUrl,
      icon_url: platformIconUrl,
      sessions: sessions.map((s) => {
        const resolvedLogoUrl = s.customLogoUrl
          ? s.customLogoUrl.startsWith('/')
            ? `${origin}${s.customLogoUrl}`
            : s.customLogoUrl
          : platformIconUrl;
        return {
          ...s,
          customLogoUrl: resolvedLogoUrl,
          logoUrl: resolvedLogoUrl,
          logo_url: resolvedLogoUrl,
          iconUrl: platformIconUrl,
          icon_url: platformIconUrl,
          checkoutUrl: `/checkout/${s.id}`,
          embedUrl: `/checkout/${s.id}?embed=1`,
        };
      }),
    });
  });

  // ============================================================================
  // STANDARD PAYMENT GATEWAY API (Stripe / Paystack-Compatible 4 Building Blocks)
  // 1. POST /api/payments/initialize       -> { checkoutUrl, reference }
  // 2. GET  /checkout/:reference           -> Hosted Checkout Page (redirects to callbackUrl?reference=...)
  // 3. GET  /api/payments/verify/:reference -> Authoritative status (paid | pending | failed | refunded)
  // 4. Signed HMAC-SHA256 Webhooks + POST /api/payments/refund
  // ============================================================================
  const resolvePublicOrigin = (req: Request): string => {
    const defaultPort = process.env.PORT || '3000';
    const envPublicUrl = (process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
    if (envPublicUrl && !envPublicUrl.includes('localhost') && !envPublicUrl.includes('127.0.0.1')) {
      return envPublicUrl;
    }
    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const proto = rawProto === 'https' ? 'https' : 'http';
    const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || `localhost:${defaultPort}`)
      .split(',')[0]
      .trim();
    const safeHost = /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(rawHost) ? rawHost : `localhost:${defaultPort}`;
    return `${proto}://${safeHost}`;
  };

  const resolveBrandUrlsForBusiness = (
    req: Request,
    customLogoUrl?: string | null
  ): {
    origin: string;
    platformIconUrl: string;
    faviconUrl: string;
    logoUrl: string;
    customLogoUrl: string | null;
  } => {
    const origin = resolvePublicOrigin(req);
    const platformIconUrl = `${origin}/looma-logo.svg`;
    const faviconUrl = `${origin}/favicon.svg`;
    const normalizedCustom =
      typeof customLogoUrl === 'string' && customLogoUrl.trim()
        ? customLogoUrl.trim().startsWith('/')
          ? `${origin}${customLogoUrl.trim()}`
          : customLogoUrl.trim()
        : null;
    return {
      origin,
      platformIconUrl,
      faviconUrl,
      logoUrl: normalizedCustom || platformIconUrl,
      customLogoUrl: normalizedCustom,
    };
  };

  const LOOMA_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none">
  <rect width="64" height="64" rx="16" fill="#0F172A"/>
  <path d="M18 16C18 14.8954 18.8954 14 20 14H26C27.1046 14 28 14.8954 28 16V38H44C45.1046 38 46 38.8954 46 40V46C46 47.1046 45.1046 48 44 48H20C18.8954 48 18 47.1046 18 46V16Z" fill="#FFFFFF"/>
  <path d="M33 20C33 18.8954 33.8954 18 35 18H44C45.1046 18 46 18.8954 46 20V26C46 27.1046 45.1046 28 44 28H35C33.8954 28 33 27.1046 33 26V20Z" fill="#2563EB"/>
  <circle cx="38" cy="33" r="4" fill="#10B981"/>
</svg>`;

  for (const iconPath of [
    '/looma-logo.svg',
    '/favicon.svg',
    '/api/connect/icon.svg',
    '/v1/connect/icon.svg',
    '/api/payments/icon.svg',
  ]) {
    app.get(iconPath, (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.status(200).send(LOOMA_LOGO_SVG);
    });
  }

  for (const brandMetaPath of ['/api/connect/brand', '/v1/connect/brand', '/api/payments/brand']) {
    app.get(brandMetaPath, (req: Request, res: Response) => {
      const { origin, platformIconUrl, faviconUrl } = resolveBrandUrlsForBusiness(req, null);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.json({
        name: 'Looma Pay',
        icon_url: platformIconUrl,
        iconUrl: platformIconUrl,
        logo_url: platformIconUrl,
        logoUrl: platformIconUrl,
        favicon_url: faviconUrl,
        faviconUrl,
        svg_data_url: `data:image/svg+xml;utf8,${encodeURIComponent(LOOMA_LOGO_SVG)}`,
        origin,
      });
    });
  }

  const authenticateMerchantGatewayAuth = (
    req: Request,
    res: Response,
    requiredScopes?: OAuthConnectScope[]
  ): {
    businessId: string;
    authType: 'SECRET_KEY' | 'OAUTH_CONNECT';
    clientId?: string;
    loomaMerchantId?: string;
    scopes?: OAuthConnectScope[];
  } | null => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const headerSecret =
      (typeof req.headers['x-looma-secret-key'] === 'string' && req.headers['x-looma-secret-key'].trim()) ||
      (typeof req.headers['x-api-key'] === 'string' && req.headers['x-api-key'].trim()) ||
      (typeof body.secretKey === 'string' && body.secretKey.trim()) ||
      (typeof body.secret_key === 'string' && body.secret_key.trim()) ||
      '';
    const bearer = extractBearerToken(req) || headerSecret;
    if (!bearer) {
      res.status(401).json({
        error:
          'Merchant authentication required. Pass Authorization: Bearer <default_secret_key> (plus optional Looma-Account: lp_acct_... header for connected merchants).',
      });
      return null;
    }

    const headerConnectAccount =
      (typeof req.headers['looma-account'] === 'string' && req.headers['looma-account'].trim()) ||
      (typeof req.headers['x-looma-account'] === 'string' && req.headers['x-looma-account'].trim()) ||
      (typeof req.headers['stripe-account'] === 'string' && req.headers['stripe-account'].trim()) ||
      (typeof req.query.loomaAccount === 'string' && req.query.loomaAccount.trim()) ||
      (typeof req.query.looma_account === 'string' && req.query.looma_account.trim()) ||
      (typeof body.connectAccountId === 'string' && body.connectAccountId.trim()) ||
      (typeof body.connect_account_id === 'string' && body.connect_account_id.trim()) ||
      (typeof body.loomaMerchantId === 'string' && body.loomaMerchantId.trim()) ||
      (typeof body.looma_merchant_id === 'string' && body.looma_merchant_id.trim()) ||
      (typeof body.merchantId === 'string' && body.merchantId.trim()) ||
      (typeof body.merchant_id === 'string' && body.merchant_id.trim()) ||
      '';
    const headerClientId =
      (typeof req.headers['x-looma-client-id'] === 'string' && req.headers['x-looma-client-id'].trim()) ||
      '';

    try {
      const auth = loomaPayPlatform.authenticateConnectMerchantWithApiKey({
        bearerSecretKey: bearer,
        connectAccountId: headerConnectAccount || undefined,
        clientId: headerClientId || undefined,
        requiredScopes,
      });
      if (!auth) {
        res.status(401).json({
          error: 'Invalid or revoked Business API Secret Key.',
        });
        return null;
      }
      return auth;
    } catch (err: any) {
      res.status(403).json({
        error: err?.message || 'Unauthorized Connect ID or insufficient OAuth scope.',
      });
      return null;
    }
  };

  // ============================================================================
  // OAUTH 2.0 + STRIPE CONNECT-STYLE PROTOCOL ENDPOINTS
  // Uses your default Business Secret API Key (lp_sec_...) + Connect ID (lp_acct_...)
  // - POST /oauth/token          (exchange authorization_code + PKCE S256 -> returns Connect ID)
  // - POST /oauth/deauthorize    (platform disconnect by looma_merchant_id)
  // - POST /oauth/revoke         (alias for /oauth/deauthorize)
  // - GET  /api/connect/account  (connected merchant profile via default Secret Key + Looma-Account)
  // ============================================================================
  const extractOAuthClientCredentials = (req: Request): { clientId: string; apiSecretKey: string } => {
    const basic = parseBasicAuthCredentials(req.headers.authorization);
    const bearer = extractBearerToken(req);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const query = (req.query && typeof req.query === 'object' ? req.query : {}) as Record<string, unknown>;
    const headerSecret =
      (typeof req.headers['x-looma-secret-key'] === 'string' ? req.headers['x-looma-secret-key'] : '') ||
      (typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'] : '');
    const clientId = String(
      basic?.clientId ||
        body.client_id ||
        body.clientId ||
        query.client_id ||
        query.clientId ||
        (typeof req.headers['x-looma-client-id'] === 'string' ? req.headers['x-looma-client-id'] : '') ||
        ''
    ).trim();
    const apiSecretKey = String(
      bearer ||
        headerSecret ||
        basic?.clientSecret ||
        body.client_secret ||
        body.clientSecret ||
        body.secret_key ||
        body.secretKey ||
        body.api_key ||
        body.apiKey ||
        query.client_secret ||
        query.clientSecret ||
        query.api_key ||
        ''
    ).trim();
    return { clientId, apiSecretKey };
  };

  const handleOAuthTokenExchange = (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    try {
      const { clientId, apiSecretKey } = extractOAuthClientCredentials(req);
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const query = (req.query && typeof req.query === 'object' ? req.query : {}) as Record<string, unknown>;
      const grantType = String(
        body.grant_type || body.grantType || query.grant_type || query.grantType || 'authorization_code'
      ).trim();
      const rawCode =
        typeof body.code === 'string'
          ? body.code
          : typeof query.code === 'string'
          ? query.code
          : undefined;
      const rawRedirectUri =
        typeof body.redirect_uri === 'string'
          ? body.redirect_uri
          : typeof body.redirectUri === 'string'
          ? body.redirectUri
          : typeof query.redirect_uri === 'string'
          ? query.redirect_uri
          : typeof query.redirectUri === 'string'
          ? query.redirectUri
          : undefined;
      const rawCodeVerifier =
        typeof body.code_verifier === 'string'
          ? body.code_verifier
          : typeof body.codeVerifier === 'string'
          ? body.codeVerifier
          : typeof query.code_verifier === 'string'
          ? query.code_verifier
          : typeof query.codeVerifier === 'string'
          ? query.codeVerifier
          : undefined;
      const result = loomaPayPlatform.exchangeOAuthToken({
        grantType,
        clientId,
        clientSecret: apiSecretKey || undefined,
        code: rawCode,
        redirectUri: rawRedirectUri,
        codeVerifier: rawCodeVerifier,
      });
      const brandUrls = resolveBrandUrlsForBusiness(req, result.custom_logo_url);
      return res.status(200).json({
        ...result,
        icon_url: brandUrls.platformIconUrl,
        iconUrl: brandUrls.platformIconUrl,
        logo_url: brandUrls.logoUrl,
        logoUrl: brandUrls.logoUrl,
        custom_logo_url: brandUrls.customLogoUrl,
        customLogoUrl: brandUrls.customLogoUrl,
        account: {
          ...result.account,
          icon_url: brandUrls.platformIconUrl,
          iconUrl: brandUrls.platformIconUrl,
          logo_url: brandUrls.logoUrl,
          logoUrl: brandUrls.logoUrl,
          custom_logo_url: brandUrls.customLogoUrl,
          customLogoUrl: brandUrls.customLogoUrl,
        },
      });
    } catch (err: any) {
      const msg = err?.message || 'OAuth token exchange failed.';
      const isClientAuthError = /client_id|Secret Key|client_secret/i.test(msg);
      return res.status(isClientAuthError ? 401 : 400).json({
        error: isClientAuthError ? 'invalid_client' : 'invalid_grant',
        error_description: msg,
      });
    }
  };

  const OAUTH_TOKEN_PATHS = [
    '/oauth/token',
    '/oauth/access_token',
    '/api/oauth/token',
    '/api/oauth/access_token',
    '/v1/oauth/token',
    '/v1/oauth/access_token',
    '/api/v1/oauth/token',
    '/connect/oauth/token',
    '/connect/token',
    '/api/connect/oauth/token',
    '/api/connect/token',
    '/v1/connect/oauth/token',
    '/v1/connect/token',
    '/api/payments/oauth/token',
    '/api/payments/connect/token',
    '/api/api/oauth/token',
  ];
  for (const path of OAUTH_TOKEN_PATHS) {
    app.post(path, handleOAuthTokenExchange);
    app.get(path, handleOAuthTokenExchange);
  }

  const handleOAuthDeauthorize = (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const { clientId, apiSecretKey } = extractOAuthClientCredentials(req);
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const query = (req.query && typeof req.query === 'object' ? req.query : {}) as Record<string, unknown>;
      const result = loomaPayPlatform.deauthorizeOAuthConnection({
        clientId,
        clientSecret: apiSecretKey,
        loomaMerchantId: String(
          body.looma_merchant_id ||
            body.loomaMerchantId ||
            body.looma_user_id ||
            body.loomaUserId ||
            body.stripe_user_id ||
            body.connect_account_id ||
            query.looma_merchant_id ||
            query.looma_user_id ||
            (typeof req.headers['looma-account'] === 'string' ? req.headers['looma-account'] : '') ||
            (typeof req.headers['x-looma-account'] === 'string' ? req.headers['x-looma-account'] : '') ||
            ''
        ),
      });
      return res.status(200).json(result);
    } catch (err: any) {
      const msg = err?.message || 'Unable to deauthorize OAuth connection.';
      const isClientAuthError = /client_id|Secret Key|client_secret/i.test(msg);
      return res.status(isClientAuthError ? 401 : 400).json({
        error: isClientAuthError ? 'invalid_client' : 'invalid_request',
        error_description: msg,
      });
    }
  };

  const OAUTH_DEAUTH_PATHS = [
    '/oauth/deauthorize',
    '/oauth/revoke',
    '/api/oauth/deauthorize',
    '/api/oauth/revoke',
    '/v1/oauth/deauthorize',
    '/v1/oauth/revoke',
    '/api/v1/oauth/deauthorize',
    '/api/v1/oauth/revoke',
    '/connect/oauth/deauthorize',
    '/connect/oauth/revoke',
    '/connect/deauthorize',
    '/connect/revoke',
    '/api/connect/oauth/deauthorize',
    '/api/connect/oauth/revoke',
    '/api/connect/deauthorize',
    '/api/connect/revoke',
    '/v1/connect/oauth/deauthorize',
    '/v1/connect/deauthorize',
    '/api/payments/oauth/deauthorize',
  ];
  for (const path of OAUTH_DEAUTH_PATHS) {
    app.post(path, handleOAuthDeauthorize);
  }

  const handleGetConnectedAccount = (req: Request, res: Response) => {
    const auth = authenticateMerchantGatewayAuth(req, res, ['account:read']);
    if (!auth) return;
    try {
      const account = loomaPayPlatform.getConnectedAccountSummary(auth.businessId, auth.scopes);
      const brandUrls = resolveBrandUrlsForBusiness(req, account.custom_logo_url);
      return res.status(200).json({
        connected: true,
        auth_mode: 'default_api_key_with_connect_id',
        looma_merchant_id: auth.loomaMerchantId,
        connect_account_id: auth.loomaMerchantId,
        merchant_id: auth.loomaMerchantId,
        icon_url: brandUrls.platformIconUrl,
        iconUrl: brandUrls.platformIconUrl,
        logo_url: brandUrls.logoUrl,
        logoUrl: brandUrls.logoUrl,
        custom_logo_url: brandUrls.customLogoUrl,
        customLogoUrl: brandUrls.customLogoUrl,
        ...(auth.clientId ? { client_id: auth.clientId } : {}),
        account: {
          ...account,
          icon_url: brandUrls.platformIconUrl,
          iconUrl: brandUrls.platformIconUrl,
          logo_url: brandUrls.logoUrl,
          logoUrl: brandUrls.logoUrl,
          custom_logo_url: brandUrls.customLogoUrl,
          customLogoUrl: brandUrls.customLogoUrl,
        },
      });
    } catch (err: any) {
      return res.status(400).json({
        error: err?.message || 'Unable to load connected merchant account.',
      });
    }
  };

  const CONNECT_ACCOUNT_PATHS = [
    '/api/connect/account',
    '/v1/connect/account',
    '/connect/account',
    '/oauth/account',
    '/api/oauth/account',
    '/v1/oauth/account',
    '/api/v1/connect/account',
    '/api/payments/connect/account',
    '/api/api/connect/account',
  ];
  for (const path of CONNECT_ACCOUNT_PATHS) {
    app.get(path, handleGetConnectedAccount);
  }

  const handleGatewayInitialize = (req: Request, res: Response) => {
    const auth = authenticateMerchantGatewayAuth(req, res, ['payments:write']);
    if (!auth) return;

    try {
      const {
        amount,
        amountMinor,
        amount_minor,
        amountDisplay,
        amountDecimal,
        currency,
        email,
        customerEmail,
        customer_email,
        customerName,
        customer_name,
        customerPhone,
        customer_phone,
        shippingAddress,
        shipping_address,
        billingAddress,
        billing_address,
        note,
        orderNote,
        order_note,
        lineItems,
        line_items,
        shippingMinor,
        shipping_minor,
        discountMinor,
        discount_minor,
        checkoutSource,
        checkout_source,
        skipCustomerForm,
        skip_customer_form,
        checkoutCustomerFields,
        checkout_customer_fields,
        customerIdentity,
        customer_identity,
        reference,
        callbackUrl,
        callback_url,
        returnUrl,
        return_url,
        successUrl,
        success_url,
        cancelUrl,
        cancel_url,
        description,
        metadata,
        expiresInMinutes,
        applicationFeeAmount,
        application_fee_amount,
      } = req.body || {};

      if (currency !== undefined && currency !== '' && !isSupportedCurrency(currency)) {
        return res.status(400).json({ error: `Unsupported currency: ${currency}` });
      }
      const bizProfile = loomaPayPlatform.getBusinessProfileById(auth.businessId);
      const resolvedCurrency: CurrencyCode = isSupportedCurrency(currency)
        ? currency
        : bizProfile?.defaultCurrency || 'GHS';

      const parsedAmountMinor = parseGatewayAmountToMinor({
        amount: amount ?? amount_minor,
        amountMinor: amountMinor ?? amount_minor,
        amountDisplay: amountDisplay ?? amountDecimal,
        currency: resolvedCurrency,
      });

      const rawAppFee = applicationFeeAmount ?? application_fee_amount;
      let parsedAppFeeMinor: bigint | undefined;
      if (rawAppFee !== undefined && rawAppFee !== null && rawAppFee !== '') {
        const feeNum = Number(rawAppFee);
        if (!Number.isInteger(feeNum) || feeNum < 0) {
          return res.status(400).json({
            error: 'applicationFeeAmount must be a non-negative integer in minor units (e.g., 250 = 2.50).',
          });
        }
        parsedAppFeeMinor = BigInt(feeNum);
      }

      const resolvedCallbackUrl =
        typeof callbackUrl === 'string'
          ? callbackUrl
          : typeof callback_url === 'string'
          ? callback_url
          : typeof returnUrl === 'string'
          ? returnUrl
          : typeof return_url === 'string'
          ? return_url
          : typeof successUrl === 'string'
          ? successUrl
          : typeof success_url === 'string'
          ? success_url
          : undefined;
      const resolvedCancelUrl =
        typeof cancelUrl === 'string'
          ? cancelUrl
          : typeof cancel_url === 'string'
          ? cancel_url
          : undefined;

      const resolvedCustomerEmail = customerEmail !== undefined ? customerEmail : customer_email;
      const resolvedCustomerName = customerName !== undefined ? customerName : customer_name;
      const resolvedCustomerPhone = customerPhone !== undefined ? customerPhone : customer_phone;
      const resolvedShippingAddress = shippingAddress !== undefined ? shippingAddress : shipping_address;
      const resolvedBillingAddress = billingAddress !== undefined ? billingAddress : billing_address;
      const resolvedNote = note !== undefined ? note : orderNote !== undefined ? orderNote : order_note;
      const resolvedLineItems = lineItems !== undefined ? lineItems : line_items;
      const resolvedShippingMinor = shippingMinor !== undefined ? shippingMinor : shipping_minor;
      const resolvedDiscountMinor = discountMinor !== undefined ? discountMinor : discount_minor;
      const resolvedCheckoutSource = checkoutSource !== undefined ? checkoutSource : checkout_source;
      const resolvedSkipCustomerForm =
        skipCustomerForm !== undefined ? skipCustomerForm : skip_customer_form;
      const resolvedCheckoutCustomerFields =
        checkoutCustomerFields !== undefined ? checkoutCustomerFields : checkout_customer_fields;
      const resolvedCustomerIdentity =
        customerIdentity !== undefined ? customerIdentity : customer_identity;

      const initialized = loomaPayPlatform.initializeGatewayPayment({
        businessId: auth.businessId,
        amountMinor: parsedAmountMinor,
        currency: resolvedCurrency,
        customerEmail: resolvedCustomerEmail,
        email,
        customerName: resolvedCustomerName,
        customerPhone: resolvedCustomerPhone,
        shippingAddress: resolvedShippingAddress,
        billingAddress: resolvedBillingAddress,
        note: resolvedNote,
        lineItems: resolvedLineItems,
        shippingMinor: resolvedShippingMinor,
        discountMinor: resolvedDiscountMinor,
        checkoutSource: resolvedCheckoutSource,
        skipCustomerForm: resolvedSkipCustomerForm,
        checkoutCustomerFields: resolvedCheckoutCustomerFields,
        customerIdentity: resolvedCustomerIdentity,
        reference: typeof reference === 'string' ? reference : undefined,
        callbackUrl: resolvedCallbackUrl,
        cancelUrl: resolvedCancelUrl,
        description: typeof description === 'string' ? description : undefined,
        metadata,
        applicationFeeAmountMinor: parsedAppFeeMinor,
        connectedPlatformClientId: auth.authType === 'OAUTH_CONNECT' ? auth.clientId : undefined,
        expiresInMinutes:
          expiresInMinutes !== undefined &&
          expiresInMinutes !== '' &&
          Number.isFinite(Number(expiresInMinutes))
            ? Number(expiresInMinutes)
            : undefined,
      });

      const brandUrls = resolveBrandUrlsForBusiness(
        req,
        initialized.intent.customLogoUrl || bizProfile?.customLogoUrl
      );
      const checkoutUrl = `${brandUrls.origin}${initialized.checkoutPath}`;

      return res.status(201).json({
        status: true,
        reference: initialized.reference,
        checkoutUrl,
        checkout_url: checkoutUrl,
        authorizationUrl: checkoutUrl,
        authorization_url: checkoutUrl,
        checkoutPath: initialized.checkoutPath,
        sessionId: initialized.sessionId,
        session_id: initialized.sessionId,
        iconUrl: brandUrls.platformIconUrl,
        icon_url: brandUrls.platformIconUrl,
        logoUrl: brandUrls.logoUrl,
        logo_url: brandUrls.logoUrl,
        customLogoUrl: brandUrls.customLogoUrl,
        custom_logo_url: brandUrls.customLogoUrl,
        brandIcon: initialized.intent.brandIcon || bizProfile?.checkoutIcon || 'initials',
        brand_icon: initialized.intent.brandIcon || bizProfile?.checkoutIcon || 'initials',
        brandAccentColor: initialized.intent.brandAccentColor || bizProfile?.checkoutAccentColor || 'slate',
        brand_accent_color: initialized.intent.brandAccentColor || bizProfile?.checkoutAccentColor || 'slate',
        merchantName: initialized.intent.merchantName,
        merchant_name: initialized.intent.merchantName,
        amount: Number(initialized.intent.amountMinor || '0'),
        amountMinor: initialized.intent.amountMinor,
        amount_minor: initialized.intent.amountMinor,
        formattedAmount: initialized.intent.formattedAmount,
        currency: initialized.intent.currency,
        customerName: initialized.intent.customerName || null,
        customerEmail: initialized.intent.customerEmail || null,
        customerPhone: initialized.intent.customerPhone || null,
        shippingAddress: initialized.intent.shippingAddress || null,
        billingAddress: initialized.intent.billingAddress || null,
        note: initialized.intent.note || null,
        lineItems: initialized.intent.lineItems || [],
        shippingMinor: initialized.intent.shippingMinor || null,
        discountMinor: initialized.intent.discountMinor || null,
        checkoutSource: initialized.intent.checkoutSource || 'external_checkout',
        skipCustomerForm: Boolean(initialized.intent.skipCustomerForm),
        checkoutCustomerFields: initialized.intent.checkoutCustomerFields || [],
        customerIdentity: initialized.intent.customerIdentity || {
          model: 'guest_checkout',
          loomaUserId: null,
          customerId: null,
          businessProfileId: null,
        },
        callbackUrl: initialized.callbackUrlWithReference || null,
        expiresAt: initialized.intent.expiresAt,
        ...(auth.authType === 'OAUTH_CONNECT'
          ? {
              connectedAccountId: auth.loomaMerchantId,
              connectedPlatformClientId: auth.clientId,
            }
          : {}),
      });
    } catch (err: any) {
      const msg = err?.message || 'Unable to initialize payment.';
      const statusCode = /Duplicate payment reference/i.test(msg) ? 409 : 400;
      return res.status(statusCode).json({ error: msg });
    }
  };

  for (const path of [
    '/api/payments/initialize',
    '/v1/payments/initialize',
    '/api/v1/payments/initialize',
    '/payments/initialize',
    '/api/api/payments/initialize',
  ]) {
    app.post(path, handleGatewayInitialize);
  }

  const handleGatewayVerify = (req: Request, res: Response) => {
    const auth = authenticateMerchantGatewayAuth(req, res, ['payments:read']);
    if (!auth) return;

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const reference = String(
      req.params.reference ||
        req.query.reference ||
        body.reference ||
        ''
    ).trim();
    if (!reference) {
      return res.status(400).json({ error: 'Payment reference is required.' });
    }

    const verification = loomaPayPlatform.verifyGatewayPayment(auth.businessId, reference);
    if (!verification) {
      return res.status(404).json({ error: 'Payment not found for this merchant.' });
    }
    const bizProfile = loomaPayPlatform.getBusinessProfileById(auth.businessId);
    const brandUrls = resolveBrandUrlsForBusiness(req, bizProfile?.customLogoUrl);

    return res.status(200).json({
      verified: true,
      ...verification,
      iconUrl: brandUrls.platformIconUrl,
      icon_url: brandUrls.platformIconUrl,
      logoUrl: brandUrls.logoUrl,
      logo_url: brandUrls.logoUrl,
      customLogoUrl: brandUrls.customLogoUrl,
      custom_logo_url: brandUrls.customLogoUrl,
      ...(auth.authType === 'OAUTH_CONNECT' ? { connectedAccountId: auth.loomaMerchantId } : {}),
    });
  };

  for (const path of [
    '/api/payments/verify/:reference',
    '/v1/payments/verify/:reference',
    '/api/v1/payments/verify/:reference',
    '/payments/verify/:reference',
    '/api/api/payments/verify/:reference',
    '/api/payments/verify',
    '/v1/payments/verify',
    '/api/v1/payments/verify',
    '/payments/verify',
    '/api/api/payments/verify',
  ]) {
    app.get(path, handleGatewayVerify);
    app.post(path, handleGatewayVerify);
  }

  const handleGatewayRefund = (req: Request, res: Response) => {
    const auth = authenticateMerchantGatewayAuth(req, res, ['refunds:write']);
    if (!auth) return;

    try {
      const { reference, transactionId, transaction_id, reason } = req.body || {};
      const refStr = typeof reference === 'string' ? reference.trim() : '';
      const txIdStr =
        typeof transactionId === 'string'
          ? transactionId.trim()
          : typeof transaction_id === 'string'
          ? transaction_id.trim()
          : '';
      if (!refStr && !txIdStr) {
        return res.status(400).json({ error: 'Provide either reference or transactionId to issue a refund.' });
      }
      const refund = loomaPayPlatform.refundGatewayPayment({
        businessId: auth.businessId,
        reference: refStr || undefined,
        transactionId: txIdStr || undefined,
        reason: typeof reason === 'string' ? reason : undefined,
      });
      return res.status(201).json({
        refunded: true,
        ...refund,
        ...(auth.authType === 'OAUTH_CONNECT' ? { connectedAccountId: auth.loomaMerchantId } : {}),
      });
    } catch (err: any) {
      const msg = err?.message || 'Unable to refund payment.';
      const statusCode = /not found/i.test(msg) ? 404 : /already been refunded/i.test(msg) ? 409 : 400;
      return res.status(statusCode).json({ error: msg });
    }
  };

  for (const path of [
    '/api/payments/refund',
    '/v1/payments/refund',
    '/api/v1/payments/refund',
    '/payments/refund',
    '/api/api/payments/refund',
  ]) {
    app.post(path, handleGatewayRefund);
  }

  // DEVELOPER PORTAL & BUSINESS STOREFRONT EXTENSIONS
  app.post('/v1/developers/apps/:id/toggle', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const appRecord = loomaPayPlatform.toggleDeveloperAppStatus(String(req.params.id));
      res.json({ app: appRecord, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch('/v1/developers/apps/:id', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const { user } = loomaPayPlatform.getCurrentUser();
      const activeBiz = loomaPayPlatform.getActiveBusiness(user.id);
      if (!activeBiz) {
        return res.status(404).json({ error: 'No active business found for this account.' });
      }
      const { name, description } = req.body || {};
      const appRecord = loomaPayPlatform.updateBusinessIntegration({
        businessId: activeBiz.id,
        appId: String(req.params.id),
        name: typeof name === 'string' ? name : undefined,
        description: typeof description === 'string' ? description : undefined,
      });
      return res.json({ app: appRecord, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  app.delete('/v1/developers/apps/:id', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const { user } = loomaPayPlatform.getCurrentUser();
      const activeBiz = loomaPayPlatform.getActiveBusiness(user.id);
      if (!activeBiz) {
        return res.status(404).json({ error: 'No active business found for this account.' });
      }
      loomaPayPlatform.deleteBusinessIntegration({
        businessId: activeBiz.id,
        appId: String(req.params.id),
      });
      return res.json({ deleted: true, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/developers/api-keys/:id/revoke', (req: Request, res: Response) => {
    try {
      const key = loomaPayPlatform.revokeApiKey(String(req.params.id));
      res.json({ key, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/developers/webhooks/:id/test', (req: Request, res: Response) => {
    try {
      const delivery = loomaPayPlatform.sendTestWebhook(
        String(req.params.id),
        String(req.body.eventType || 'payment.succeeded')
      );
      res.status(201).json({ delivery, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // ADMIN COMPLIANCE, RISK, ACCOUNT STATE & AUTHORITATIVE RELATIONAL LEDGER
  const requireAdminUser = (req: Request, res: Response): boolean => {
    const authUser = (req as any).authUser;
    if (!authUser) {
      res.status(401).json({ error: 'Administrator authentication is required.' });
      return false;
    }
    if (!authUser.adminRole || authUser.adminRole === 'NONE') {
      res.status(403).json({ error: 'Administrator permissions are required for this action.' });
      return false;
    }
    return true;
  };

  app.get('/v1/admin/ledger', async (req: Request, res: Response) => {
    if (!requireAdminUser(req, res)) return;
    try {
      const ledgerView = await readRelationalAdminLedgerView(loomaPayPlatform);
      res.json(ledgerView);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to query relational ledger tables.' });
    }
  });

  app.get('/v1/admin/ledger/verify', async (req: Request, res: Response) => {
    if (!requireAdminUser(req, res)) return;
    try {
      const integrity = isDatabaseConfigured()
        ? await verifyRelationalLedgerIntegrity()
        : loomaPayPlatform.ledger.verifyLedgerIntegrity();
      const reconciliation = isDatabaseConfigured()
        ? await runRelationalSnapshotReconciliation()
        : undefined;
      res.json({
        integrity,
        reconciliation,
        source: isDatabaseConfigured() ? 'postgres_relational' : 'memory',
        verifiedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to verify relational ledger integrity.' });
    }
  });

  app.get('/v1/admin/ledger/reconcile', async (req: Request, res: Response) => {
    if (!requireAdminUser(req, res)) return;
    try {
      if (!isDatabaseConfigured()) {
        const ledgerView = await readRelationalAdminLedgerView(loomaPayPlatform);
        return res.json({
          source: 'memory',
          reconciliation: ledgerView.reconciliation,
          verifiedAt: new Date().toISOString(),
        });
      }
      const reconciliation = await runRelationalSnapshotReconciliation();
      return res.json({
        source: 'postgres_relational',
        reconciliation,
        verifiedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to reconcile ledger snapshot.' });
    }
  });

  app.post('/v1/admin/kyc/:id/review', (req: Request, res: Response) => {
    if (!requireAdminUser(req, res)) return;
    try {
      const { decision, notes } = req.body;
      const updated = loomaPayPlatform.reviewKycCase({
        caseId: String(req.params.id),
        decision: decision === 'REJECTED' ? 'REJECTED' : 'APPROVED',
        notes: notes || 'Reviewed by Compliance Officer',
      });
      res.json({ kycCase: updated, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/admin/kyb/:id/review', (req: Request, res: Response) => {
    if (!requireAdminUser(req, res)) return;
    try {
      const { decision, notes } = req.body || {};
      const updated = loomaPayPlatform.reviewKybCase({
        caseId: String(req.params.id),
        decision: decision === 'REJECTED' ? 'REJECTED' : 'APPROVED',
        notes: notes || 'Reviewed by Compliance Officer',
      });
      res.json({ kybCase: updated, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/admin/risk', (req: Request, res: Response) => {
    if (!requireAdminUser(req, res)) return;
    try {
      const { subjectType, subjectId, ruleCode, severity, summary } = req.body || {};
      if (!['USER', 'BUSINESS', 'TRANSACTION'].includes(subjectType)) {
        return res.status(400).json({ error: 'Invalid risk subjectType.' });
      }
      if (!['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(severity)) {
        return res.status(400).json({ error: 'Invalid risk severity.' });
      }
      const alert = loomaPayPlatform.createRiskAlert({
        subjectType,
        subjectId: String(subjectId || ''),
        ruleCode: String(ruleCode || ''),
        severity,
        summary: String(summary || ''),
      });
      return res.status(201).json({ alert, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to create risk alert.' });
    }
  });

  app.post('/v1/admin/risk/:id/status', (req: Request, res: Response) => {
    if (!requireAdminUser(req, res)) return;
    try {
      const { status } = req.body;
      if (!['OPEN', 'INVESTIGATING', 'RESOLVED'].includes(status)) {
        return res.status(400).json({ error: 'Invalid risk alert status.' });
      }
      const alert = loomaPayPlatform.updateRiskAlertStatus(String(req.params.id), status);
      res.json({ alert, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/admin/users/:id/role', (req: Request, res: Response) => {
    if (!requireAdminUser(req, res)) return;
    try {
      const { adminRole } = req.body || {};
      const user = loomaPayPlatform.updateUserAdminRole(String(req.params.id), adminRole);
      res.json({ user, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      const status = String(err?.message || '').includes('Super Auditor') ? 403 : 400;
      res.status(status).json({ error: err.message });
    }
  });

  app.post('/v1/admin/users/:id/status', (req: Request, res: Response) => {
    if (!requireAdminUser(req, res)) return;
    try {
      const { status } = req.body || {};
      const user = loomaPayPlatform.updateUserStatus(String(req.params.id), status);
      res.json({ user, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/admin/merchants/:id/status', (req: Request, res: Response) => {
    if (!requireAdminUser(req, res)) return;
    try {
      const { status, payoutDestinationVerified } = req.body || {};
      const merchant = loomaPayPlatform.updateBusinessAdminStatus(String(req.params.id), {
        status,
        payoutDestinationVerified,
      });
      res.json({ merchant, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/admin/payouts/:id/decision', (req: Request, res: Response) => {
    if (!requireAdminUser(req, res)) return;
    try {
      const { decision, reason } = req.body || {};
      if (decision !== 'APPROVE' && decision !== 'REJECT') {
        return res.status(400).json({ error: "decision must be 'APPROVE' or 'REJECT'." });
      }
      const payout = loomaPayPlatform.adminDecidePayout(String(req.params.id), decision, reason);
      return res.json({ payout, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      const msg = String(err?.message || 'Unable to process payout decision.');
      const status = msg.includes('RBAC Policy Denial') ? 403 : 400;
      return res.status(status).json({ error: msg });
    }
  });

  app.post('/v1/admin/markets/:countryCode', (req: Request, res: Response) => {
    if (!requireAdminUser(req, res)) return;
    try {
      const { launchStatus, singleTxLimitMinor, dailyLimitMinor } = req.body || {};
      const market = loomaPayPlatform.updateMarketConfig(String(req.params.countryCode), {
        launchStatus,
        singleTxLimitMinor,
        dailyLimitMinor,
      });
      return res.json({ market, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to update market configuration.' });
    }
  });

  app.post('/v1/admin/accounts/:id/status', (req: Request, res: Response) => {
    if (!requireAdminUser(req, res)) return;
    try {
      const { status } = req.body;
      if (!['ACTIVE', 'RESTRICTED', 'SUSPENDED', 'CLOSED'].includes(status)) {
        return res.status(400).json({ error: 'Invalid account state.' });
      }
      const account = loomaPayPlatform.updateAccountStatus(String(req.params.id), status);
      res.json({ account, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // Explicit guard enforcing Rule #9: No endpoint allows direct editing of posted balances
  app.post('/v1/admin/accounts/:id/edit-balance', (_req: Request, res: Response) => {
    res.status(200).json({
      rejected: true,
      policyCode: 'RULE_9_IMMUTABLE_POSTED_BALANCE',
      error:
        'SECURITY POLICY VIOLATION (Rule #9): Direct editing of posted financial balances is strictly prohibited. All balance changes must be posted via balanced double-entry journal entries or contra-reversals.',
    });
  });

  // Mount Phases 2–8 Platform Domain APIs (FX, Beneficiaries, Canonical Checkout/Capture/Partial Refunds,
  // Enhanced Links, Invoicing & PDFs, Recurring Billing & Jobs, Marketplace Splits, Risk/AML,
  // Disputes, Settlements & Treasury, Developer Telemetry/Replay, Virtual Accounts, Card Issuing, Connect Certification)
  app.use(
    '/v1',
    createPlatformDomainsRouter({
      getAuthenticatedUser: (req) => {
        if ((req as any).authUser) return (req as any).authUser;
        const bearer = extractBearerToken(req);
        if (bearer) {
          const fromBearer = loomaPayPlatform.verifySessionToken(bearer);
          if (fromBearer) return fromBearer;
        }
        const cookie = extractSessionCookie(req);
        if (cookie) {
          return loomaPayPlatform.verifySessionToken(cookie);
        }
        return null;
      },
      connectorEnv: options?.connectorEnv,
      connectorFetch: options?.connectorFetch,
    })
  );

  // Ensure unmatched API endpoints always return JSON 404 (never HTML)
  const apiPrefixes = ['/v1/', '/api/', '/payments/', '/oauth/', '/connect/'];
  app.use((req: Request, res: Response, next) => {
    const isApiPath =
      apiPrefixes.some((prefix) => req.path.startsWith(prefix)) ||
      req.path === '/v1' ||
      req.path === '/api';
    if (!isApiPath) {
      return next();
    }
    return res.status(404).json({
      error: `API endpoint not found: ${req.method} ${req.path}`,
    });
  });

  // Global Express JSON error middleware so malformed payloads or runtime errors return JSON instead of HTML
  app.use((err: any, req: Request, res: Response, next: express.NextFunction) => {
    if (res.headersSent) {
      return next(err);
    }
    const status =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
        ? err.statusCode
        : 500;
    return res.status(status).json({
      error: err?.message || 'Unexpected API server error.',
    });
  });

  return app;
}
