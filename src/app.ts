// LOOMA PAY — Express Application Factory (shared by Node.js server.ts and Cloudflare Worker src/worker.ts)

import express, { Request, Response } from "express";
import { loomaPayPlatform } from "./core/platform";
import { parseDisplayAmountToMinor, CurrencyCode, isSupportedCurrency } from "./core/money";
import { parseGatewayAmountToMinor } from "./core/gateway";
import { parseBasicAuthCredentials, OAuthConnectScope } from "./core/connect";
import {
  persistPlatformState,
  getPersistenceStatus,
} from "./db/persistence";

export function createLoomaPayApp(options?: { autoPersist?: boolean }) {
  const app = express();

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '256kb' }));

  // Security headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Automatically persist platform state to PostgreSQL after mutating requests (Node mode)
  if (options?.autoPersist !== false) {
  app.use((req, res, next) => {
    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
    if (isMutating) {
      res.on('finish', () => {
        if (res.statusCode < 500) {
          void persistPlatformState(loomaPayPlatform).catch((err) => {
            console.error('[LOOMA PAY] Failed to persist state to PostgreSQL:', err?.message || err);
          });
        }
      });
    }
    next();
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
    if (req.path.startsWith('/developer/')) {
      return next();
    }
    if (
      req.path === '/auth/login' ||
      req.path === '/auth/register' ||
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
      return loomaPayPlatform.runAsUser(authUser.id, () =>
        loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: true })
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
  app.get('/v1/health', (_req: Request, res: Response) => {
    const integrity = loomaPayPlatform.ledger.verifyLedgerIntegrity();
    const persistence = getPersistenceStatus();
    const healthy = integrity.valid && persistence.ready;
    res.status(healthy ? 200 : 503).json({
      status: healthy ? 'HEALTHY' : 'DEGRADED',
      service: 'looma-pay-core-api',
      version: '1.0.0',
      environment: process.env.APP_ENV || 'sandbox',
      database: persistence.backend,
      liveMoneyActive: false,
      ledgerIntegrity: integrity.valid,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/v1/ready', (_req: Request, res: Response) => {
    const integrity = loomaPayPlatform.ledger.verifyLedgerIntegrity();
    res.json({
      ready: integrity.valid,
      checkedEntries: integrity.totalEntriesChecked,
      currencies: integrity.currenciesVerified,
    });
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
        '/v1/admin/ledger/verify': { get: { summary: 'Run full double-entry trial balance invariant verification' } },
      },
    });
  });

  // ============================================================================
  // SHARED AUTHENTICATION (SIGN IN, CREATE ACCOUNT WITH ACCOUNT TYPE, LOGOUT)
  // ============================================================================
  app.post('/v1/auth/register', (req: Request, res: Response) => {
    try {
      const { accountType, fullName, email, password, phone, defaultCurrency, businessName, industry } =
        req.body || {};
      const result = loomaPayPlatform.registerAccount({
        accountType,
        fullName: String(fullName || ''),
        email: String(email || ''),
        password: String(password || ''),
        phone: typeof phone === 'string' ? phone : undefined,
        defaultCurrency: isSupportedCurrency(defaultCurrency) ? defaultCurrency : 'USD',
        businessName: typeof businessName === 'string' ? businessName : undefined,
        industry: typeof industry === 'string' ? industry : undefined,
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
    const snapshot = loomaPayPlatform.runAsUser(authUser.id, () =>
      loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: true })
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
  app.post('/v1/transfers', (req: Request, res: Response) => {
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

      const tx = loomaPayPlatform.executeTransfer({
        senderAccountId,
        recipientAccountId: recipientAccountId || undefined,
        recipientQuery: typeof recipientQuery === 'string' ? recipientQuery.trim() : undefined,
        transferChannel: channel,
        recipientLabel: typeof recipientLabel === 'string' ? recipientLabel.trim() : '',
        recipientIdentifier: recipientIdentifier || recipientQuery || recipientAccountId || 'EXT-RECIPIENT',
        currency: curr,
        amountMinor: parsed.amountMinor,
        description: typeof description === 'string' ? description.trim() : '',
        idempotencyKey: idempotencyKey || `trf-${Date.now()}`,
      });

      res.status(201).json({ transaction: tx, snapshot: getSnapshotForRequest(req) });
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
    return res.json({ intent });
  });

  app.post('/v1/public/checkout/:id/complete', (req: Request, res: Response) => {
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

      const payerName = String(req.body?.payerName || existing.customerName || '').trim().slice(0, 80);
      const receiptEmail =
        typeof req.body?.receiptEmail === 'string' && req.body.receiptEmail.trim()
          ? req.body.receiptEmail.trim().slice(0, 120)
          : existing.customerEmail;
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

      if (!payerName) {
        return res.status(400).json({ error: 'Enter your full name to complete checkout.' });
      }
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
            customerName: payerName,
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
            customerName: payerName,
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

      const hasAuthenticatedSession = Boolean((req as any).authUser);
      const result = loomaPayPlatform.confirmPaymentIntent({
        paymentIntentId: existing.id,
        paymentMethod,
        payerIdentifier,
        customerAmountMinor,
        simulateOutcome: 'SUCCEED',
        useExternalClearing: !hasAuthenticatedSession,
      });

      const updatedPublicIntent = loomaPayPlatform.getPublicPaymentIntentById(existing.id);
      const canonicalReference =
        updatedPublicIntent?.reference ||
        result.intent.gatewayReference ||
        result.intent.orderReference ||
        result.transaction?.reference ||
        existing.id;
      return res.status(201).json({
        intent: updatedPublicIntent,
        reference: canonicalReference,
        callbackRedirectUrl: updatedPublicIntent?.callbackRedirectUrl || updatedPublicIntent?.successUrl || null,
        receipt: {
          reference: canonicalReference,
          transactionId: result.transaction?.id || result.intent.transactionId || undefined,
          transactionReference: result.intent.transactionReference,
          orderReference: result.intent.orderReference || result.intent.generatedInvoiceNumber || existing.id,
          invoiceNumber: result.intent.generatedInvoiceNumber,
          formattedAmount: result.transaction?.formattedAmount || result.intent.formattedAmount,
          currency: result.transaction?.currency || existing.currency,
          payerName,
          paymentMethod,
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
  app.post('/v1/businesses/:id/payouts', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const { sourceAccountId, destinationType, destinationProvider, destinationAccountMasked, destinationName, amountDisplay } =
        req.body;
      if (!sourceAccountId || !amountDisplay || !destinationName) {
        return res.status(400).json({ error: 'Source account, destination name, and amount are required.' });
      }
      const acc = loomaPayPlatform.getAccount(sourceAccountId);
      const parsed = parseDisplayAmountToMinor(String(amountDisplay), acc.currency);

      const payout = loomaPayPlatform.initiatePayout({
        sourceAccountId,
        destinationType: destinationType || 'BANK_ACCOUNT',
        destinationProvider: destinationProvider || 'Ecobank Ghana (GHIPSS)',
        destinationAccountMasked: destinationAccountMasked || 'GH44 ECOB **** **** 8821',
        destinationName,
        amountMinor: parsed.amountMinor,
      });
      res.status(201).json({ payout, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/payouts/:id/approve', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const payout = loomaPayPlatform.approveDualControlPayout(String(req.params.id));
      res.json({ payout, snapshot: getSnapshotForRequest(req) });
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

  // PERSONAL PAYMENT METHODS (No CVV stored — Rule #11)
  app.post('/v1/payment-methods', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'PERSONAL')) return;
    try {
      const { methodType, provider, providerId, label, identifierLast4, currency, expiry, cvv } = req.body || {};
      if (cvv !== undefined && String(cvv).trim().length > 0) {
        return res.status(400).json({ error: 'Card security codes (CVV) must never be submitted or stored.' });
      }
      if (!provider || !label || !identifierLast4) {
        return res.status(400).json({ error: 'Provider, nickname, and account/card/phone details are required.' });
      }
      const curr: CurrencyCode = isSupportedCurrency(currency) ? currency : 'GHS';
      const method = loomaPayPlatform.addPaymentMethod({
        methodType: methodType || 'MOBILE_MONEY',
        provider: String(provider),
        providerId: typeof providerId === 'string' ? providerId : undefined,
        label: String(label),
        identifierLast4: String(identifierLast4),
        currency: curr,
        expiry: typeof expiry === 'string' ? expiry : undefined,
      });
      res.status(201).json({ method, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/payment-methods/:id/default', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'PERSONAL')) return;
    try {
      const method = loomaPayPlatform.setDefaultPaymentMethod(String(req.params.id));
      res.json({ method, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch('/v1/payment-methods/:id', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'PERSONAL')) return;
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
    if (!requireAccountType(req, res, 'PERSONAL')) return;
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

  app.post('/v1/businesses/:id/settings', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const {
        displayName,
        checkoutBrandName,
        paymentLinkBrandName,
        checkoutIcon,
        checkoutAccentColor,
        customLogoUrl,
        showPoweredBy,
        poweredByLabel,
        contactPhone,
        contactEmail,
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
        checkoutBrandName,
        paymentLinkBrandName,
        checkoutIcon,
        checkoutAccentColor,
        customLogoUrl: customLogoUrl === null || typeof customLogoUrl === 'string' ? customLogoUrl : undefined,
        showPoweredBy: typeof showPoweredBy === 'boolean' ? showPoweredBy : undefined,
        poweredByLabel: poweredByLabel === null || typeof poweredByLabel === 'string' ? poweredByLabel : undefined,
        contactPhone: contactPhone === null || typeof contactPhone === 'string' ? contactPhone : undefined,
        contactEmail: contactEmail === null || typeof contactEmail === 'string' ? contactEmail : undefined,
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

  // OAUTH 2.0 CONSENT CONTEXT & MERCHANT APPROVAL DECISION (/v1/oauth/authorize/*)
  app.get('/v1/oauth/authorize/context', (req: Request, res: Response) => {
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

  app.post('/v1/oauth/authorize/decision', (req: Request, res: Response) => {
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

      return res.status(201).json({
        sessionId: form.id,
        checkoutForm: form,
        session: form,
        checkoutUrl: `/checkout/${form.id}`,
        embedUrl: `/checkout/${form.id}?embed=1`,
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
    return res.json({
      sessionId: form.id,
      session: form,
      checkoutForm: form,
      checkoutUrl: `/checkout/${form.id}`,
      embedUrl: `/checkout/${form.id}?embed=1`,
    });
  };

  app.get('/v1/developer/checkout-forms/:id', handleGetDeveloperCheckoutSession);
  app.get('/v1/developer/checkout-sessions/:id', handleGetDeveloperCheckoutSession);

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
    const sessions = loomaPayPlatform.listDeveloperCheckoutSessions(auth.businessId, {
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined,
    });
    return res.json({
      sessions: sessions.map((s) => ({
        ...s,
        checkoutUrl: `/checkout/${s.id}`,
        embedUrl: `/checkout/${s.id}?embed=1`,
      })),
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
    const bearer = extractBearerToken(req);
    if (!bearer) {
      res.status(401).json({
        error:
          'Merchant authentication required. Pass Authorization: Bearer <default_secret_key> (plus optional Looma-Account: lp_acct_... header for connected merchants).',
      });
      return null;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const headerConnectAccount =
      (typeof req.headers['looma-account'] === 'string' && req.headers['looma-account'].trim()) ||
      (typeof req.headers['x-looma-account'] === 'string' && req.headers['x-looma-account'].trim()) ||
      (typeof req.query.loomaAccount === 'string' && req.query.loomaAccount.trim()) ||
      (typeof body.connectAccountId === 'string' && body.connectAccountId.trim()) ||
      (typeof body.loomaMerchantId === 'string' && body.loomaMerchantId.trim()) ||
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
    const clientId = String(
      basic?.clientId ||
        body.client_id ||
        body.clientId ||
        (typeof req.headers['x-looma-client-id'] === 'string' ? req.headers['x-looma-client-id'] : '') ||
        ''
    ).trim();
    const apiSecretKey = String(
      bearer || basic?.clientSecret || body.client_secret || body.clientSecret || body.api_key || ''
    ).trim();
    return { clientId, apiSecretKey };
  };

  app.post('/oauth/token', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    try {
      const { clientId, apiSecretKey } = extractOAuthClientCredentials(req);
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const grantType = String(body.grant_type || body.grantType || 'authorization_code').trim();
      const result = loomaPayPlatform.exchangeOAuthToken({
        grantType,
        clientId,
        clientSecret: apiSecretKey || undefined,
        code: typeof body.code === 'string' ? body.code : undefined,
        redirectUri:
          typeof body.redirect_uri === 'string'
            ? body.redirect_uri
            : typeof body.redirectUri === 'string'
            ? body.redirectUri
            : undefined,
        codeVerifier:
          typeof body.code_verifier === 'string'
            ? body.code_verifier
            : typeof body.codeVerifier === 'string'
            ? body.codeVerifier
            : undefined,
      });
      return res.status(200).json(result);
    } catch (err: any) {
      const msg = err?.message || 'OAuth token exchange failed.';
      const isClientAuthError = /client_id|Secret Key|client_secret/i.test(msg);
      return res.status(isClientAuthError ? 401 : 400).json({
        error: isClientAuthError ? 'invalid_client' : 'invalid_grant',
        error_description: msg,
      });
    }
  });

  const handleOAuthDeauthorize = (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const { clientId, apiSecretKey } = extractOAuthClientCredentials(req);
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const result = loomaPayPlatform.deauthorizeOAuthConnection({
        clientId,
        clientSecret: apiSecretKey,
        loomaMerchantId: String(
          body.looma_merchant_id ||
            body.loomaMerchantId ||
            body.connect_account_id ||
            (typeof req.headers['looma-account'] === 'string' ? req.headers['looma-account'] : '') ||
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

  app.post('/oauth/deauthorize', handleOAuthDeauthorize);
  app.post('/oauth/revoke', handleOAuthDeauthorize);

  app.get('/api/connect/account', (req: Request, res: Response) => {
    const auth = authenticateMerchantGatewayAuth(req, res, ['account:read']);
    if (!auth) return;
    try {
      const account = loomaPayPlatform.getConnectedAccountSummary(auth.businessId, auth.scopes);
      return res.status(200).json({
        connected: true,
        auth_mode: 'default_api_key_with_connect_id',
        looma_merchant_id: auth.loomaMerchantId,
        ...(auth.clientId ? { client_id: auth.clientId } : {}),
        account,
      });
    } catch (err: any) {
      return res.status(400).json({
        error: err?.message || 'Unable to load connected merchant account.',
      });
    }
  });

  app.post('/api/payments/initialize', (req: Request, res: Response) => {
    const auth = authenticateMerchantGatewayAuth(req, res, ['payments:write']);
    if (!auth) return;

    try {
      const {
        amount,
        amountMinor,
        amountDisplay,
        currency,
        email,
        customerEmail,
        customerName,
        reference,
        callbackUrl,
        callback_url,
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
        amount,
        amountMinor,
        amountDisplay,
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
          : undefined;
      const resolvedCancelUrl =
        typeof cancelUrl === 'string'
          ? cancelUrl
          : typeof cancel_url === 'string'
          ? cancel_url
          : undefined;

      const initialized = loomaPayPlatform.initializeGatewayPayment({
        businessId: auth.businessId,
        amountMinor: parsedAmountMinor,
        currency: resolvedCurrency,
        email: typeof email === 'string' ? email : typeof customerEmail === 'string' ? customerEmail : undefined,
        customerName: typeof customerName === 'string' ? customerName : undefined,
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

      const origin = resolvePublicOrigin(req);
      const checkoutUrl = `${origin}${initialized.checkoutPath}`;

      return res.status(201).json({
        status: true,
        reference: initialized.reference,
        checkoutUrl,
        authorizationUrl: checkoutUrl,
        checkoutPath: initialized.checkoutPath,
        sessionId: initialized.sessionId,
        amount: Number(initialized.intent.amountMinor || '0'),
        amountMinor: initialized.intent.amountMinor,
        formattedAmount: initialized.intent.formattedAmount,
        currency: initialized.intent.currency,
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
  });

  app.get('/api/payments/verify/:reference', (req: Request, res: Response) => {
    const auth = authenticateMerchantGatewayAuth(req, res, ['payments:read']);
    if (!auth) return;

    const reference = String(req.params.reference || '').trim();
    if (!reference) {
      return res.status(400).json({ error: 'Payment reference is required.' });
    }

    const verification = loomaPayPlatform.verifyGatewayPayment(auth.businessId, reference);
    if (!verification) {
      return res.status(404).json({ error: 'Payment not found for this merchant.' });
    }

    return res.status(200).json({
      verified: true,
      ...verification,
      ...(auth.authType === 'OAUTH_CONNECT' ? { connectedAccountId: auth.loomaMerchantId } : {}),
    });
  });

  app.post('/api/payments/refund', (req: Request, res: Response) => {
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
  });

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

  // ADMIN COMPLIANCE, RISK, ACCOUNT STATE & LEDGER VERIFICATION
  app.get('/v1/admin/ledger/verify', (_req: Request, res: Response) => {
    const integrity = loomaPayPlatform.ledger.verifyLedgerIntegrity();
    res.json({ integrity, verifiedAt: new Date().toISOString() });
  });

  app.post('/v1/admin/kyc/:id/review', (req: Request, res: Response) => {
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

  app.post('/v1/admin/risk/:id/status', (req: Request, res: Response) => {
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

  app.post('/v1/admin/accounts/:id/status', (req: Request, res: Response) => {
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

  return app;
}
