// LOOMA PAY — Main Server & Versioned REST API (/v1/*)
// Serves both the versioned financial API and the Vite React SPA on port 3000.

import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { loomaPayPlatform } from './src/core/platform';
import { parseDisplayAmountToMinor, CurrencyCode, isSupportedCurrency } from './src/core/money';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '1mb' }));

  // Security headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Bearer session resolution & strict account-type authorization helpers
  const extractBearerToken = (req: Request): string | null => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    return token.length > 0 ? token : null;
  };

  app.use('/v1', (req, res, next) => {
    const token = extractBearerToken(req);
    if (!token) return next();
    const user = loomaPayPlatform.verifySessionToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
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
    res.status(integrity.valid ? 200 : 503).json({
      status: integrity.valid ? 'HEALTHY' : 'DEGRADED',
      service: 'looma-pay-core-api',
      version: '1.0.0',
      environment: process.env.APP_ENV || 'sandbox',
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
      servers: [{ url: 'https://api.pay.looma.com/v1', description: 'Production Gateway' }, { url: '/v1', description: 'Sandbox Runtime' }],
      paths: {
        '/me': { get: { summary: 'Get authenticated Looma Auth user identity' } },
        '/financial-profile': { get: { summary: 'Get financial KYC tier, sanctions status, and limits' } },
        '/kyc/status': { get: { summary: 'Get financial KYC verification status' } },
        '/kyc/submit': { post: { summary: 'Submit financial KYC verification documents' } },
        '/accounts': {
          get: { summary: 'List personal, business, and creator financial accounts with exact minor-unit balances' },
          post: { summary: 'Provision a new multi-currency financial account and double-entry liability ledger account' },
        },
        '/accounts/{id}': { get: { summary: 'Get financial account details' } },
        '/accounts/{id}/balance': { get: { summary: 'Get available, pending, reserved, and posted balance in minor units' } },
        '/accounts/{id}/transactions': { get: { summary: 'List immutable transactions for an account' } },
        '/accounts/{id}/statement': { get: { summary: 'Generate double-entry account statement' } },
        '/transfers': { post: { summary: 'Execute internal or domestic mobile-money/bank transfer with idempotency protection' } },
        '/payment-intents': { post: { summary: 'Create a Looma Checkout payment intent' } },
        '/payment-intents/{id}': { get: { summary: 'Retrieve checkout payment intent status' } },
        '/payment-intents/{id}/confirm': { post: { summary: 'Server-side confirmation of payment intent via Sandbox Provider' } },
        '/payment-links': { post: { summary: 'Create shareable payment collection link' } },
        '/businesses/{id}/refunds': { post: { summary: 'Issue contra-reversal refund for a settled payment' } },
        '/businesses/{id}/payouts': { post: { summary: 'Initiate payout with dual-approval enforcement' } },
        '/creators/earnings': { get: { summary: 'List creator tips, subscriptions, and revenue-share split statements' } },
        '/creators/tips': { post: { summary: 'Process simulated creator tip with 90/10 ledger split' } },
        '/developers/apps': { post: { summary: 'Register developer OAuth/API application' } },
        '/developers/api-keys': { post: { summary: 'Roll or provision scoped sandbox API keys' } },
        '/developers/webhooks': { post: { summary: 'Register HMAC-SHA256 signed webhook endpoint' } },
        '/admin/ledger/verify': { get: { summary: 'Run full double-entry trial balance invariant verification' } },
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
      res.json({
        token: result.token,
        user: result.user,
        snapshot,
      });
    } catch (err: any) {
      res.status(401).json({ error: err.message || 'Invalid email or password.' });
    }
  });

  app.post('/v1/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      loomaPayPlatform.revokeSessionToken(token);
    }
    res.json({ ok: true });
  });

  app.get('/v1/auth/session', (req: Request, res: Response) => {
    const authUser = (req as any).authUser;
    if (!authUser) {
      return res.status(401).json({ authenticated: false });
    }
    const snapshot = loomaPayPlatform.runAsUser(authUser.id, () =>
      loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: true })
    );
    res.json({ authenticated: true, user: authUser, snapshot });
  });

  // ============================================================================
  // UNIFIED PLATFORM SNAPSHOT & SPECIFICATION REST ENDPOINTS (Section 16)
  // ============================================================================
  app.get('/v1/platform/snapshot', (req: Request, res: Response) => {
    try {
      res.json(getSnapshotForRequest(req));
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to load platform snapshot' });
    }
  });

  app.get('/v1/me', (_req: Request, res: Response) => {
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
    const snap = loomaPayPlatform.getFullPlatformSnapshot();
    const txs = snap.transactions.filter(
      (t) => t.sourceAccountId === accountId || t.destinationAccountId === accountId
    );
    res.json(txs);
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

  // TRANSFERS
  app.post('/v1/transfers', (req: Request, res: Response) => {
    try {
      const {
        senderAccountId,
        recipientAccountId,
        transferChannel,
        recipientLabel,
        recipientIdentifier,
        currency,
        amountDisplay,
        description,
        idempotencyKey,
      } = req.body;

      if (!senderAccountId || !amountDisplay || !recipientLabel) {
        return res.status(400).json({ error: 'Sender account, recipient name, and amount are required.' });
      }
      const sender = loomaPayPlatform.getAccount(senderAccountId);
      const curr: CurrencyCode = isSupportedCurrency(currency) ? currency : sender.currency;
      const parsed = parseDisplayAmountToMinor(String(amountDisplay), curr);

      const tx = loomaPayPlatform.executeTransfer({
        senderAccountId,
        recipientAccountId: recipientAccountId || undefined,
        transferChannel: transferChannel || 'INTERNAL_LEDGER',
        recipientLabel,
        recipientIdentifier: recipientIdentifier || recipientAccountId || 'EXT-RECIPIENT',
        currency: curr,
        amountMinor: parsed.amountMinor,
        description: description || `Transfer to ${recipientLabel}`,
        idempotencyKey: idempotencyKey || `trf-${Date.now()}`,
      });

      res.status(201).json({ transaction: tx, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // CHECKOUT & PAYMENT INTENTS (Business Account Only)
  app.post('/v1/payment-intents', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const { orderReference, currency, amountDisplay, description, customerName, customerEmail } = req.body;
      const activeBiz = loomaPayPlatform.getActiveBusiness();
      if (!activeBiz) {
        return res.status(403).json({ error: 'No active business profile found for this account.' });
      }
      const curr: CurrencyCode = isSupportedCurrency(currency)
        ? currency
        : (activeBiz.defaultCurrency as CurrencyCode);
      const parsed = parseDisplayAmountToMinor(String(amountDisplay || ''), curr);
      const intent = loomaPayPlatform.createPaymentIntent({
        merchantBusinessId: activeBiz.id,
        orderReference: orderReference || `ORD-${Date.now().toString().slice(-5)}`,
        currency: curr,
        amountMinor: parsed.amountMinor,
        description: description || 'Looma Checkout Order',
        customerName,
        customerEmail,
      });
      res.status(201).json({ intent, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/payment-intents/:id/confirm', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'BUSINESS')) return;
    try {
      const { paymentMethod, payerIdentifier, simulateOutcome } = req.body;
      const result = loomaPayPlatform.confirmPaymentIntent({
        paymentIntentId: String(req.params.id),
        paymentMethod: paymentMethod || 'MTN_MOMO_GH',
        payerIdentifier: payerIdentifier || '+233 24 891 4402',
        simulateOutcome: simulateOutcome || 'SUCCEED',
      });
      res.json({ ...result, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/v1/payment-links', (req: Request, res: Response) => {
    try {
      const { ownerType, destinationAccountId, title, description, currency, amountDisplay } = req.body;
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
        currency: curr,
        amountMinor: parsed.amountMinor,
      });
      res.status(201).json({ link, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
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
      const { methodType, provider, label, identifierLast4, currency } = req.body;
      if (!provider || !label || !identifierLast4) {
        return res.status(400).json({ error: 'Provider, label, and last 4 digits are required.' });
      }
      const curr: CurrencyCode = isSupportedCurrency(currency) ? currency : 'GHS';
      const method = loomaPayPlatform.addPaymentMethod({
        methodType: methodType || 'MOBILE_MONEY',
        provider,
        label,
        identifierLast4: String(identifierLast4),
        currency: curr,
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

  app.post('/v1/personal/preferences', (req: Request, res: Response) => {
    if (!requireAccountType(req, res, 'PERSONAL')) return;
    try {
      const { defaultCurrency, phone } = req.body;
      const result = loomaPayPlatform.updatePersonalPreferences({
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
      const { displayName, payoutDestinationBank, payoutDestinationAccountMasked } = req.body;
      const business = loomaPayPlatform.updateBusinessSettings({
        businessId: String(req.params.id),
        displayName,
        payoutDestinationBank,
        payoutDestinationAccountMasked,
      });
      res.json({ business, snapshot: getSnapshotForRequest(req) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // DEVELOPER PORTAL EXTENSIONS
  app.post('/v1/developers/apps/:id/toggle', (req: Request, res: Response) => {
    try {
      const appRecord = loomaPayPlatform.toggleDeveloperAppStatus(String(req.params.id));
      res.json({ app: appRecord, snapshot: loomaPayPlatform.getFullPlatformSnapshot() });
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

  // ============================================================================
  // VITE MIDDLEWARE (DEVELOPMENT) OR STATIC DIST (PRODUCTION)
  // ============================================================================
  const distPath = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distPath);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*all', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[LOOMA PAY] Financial Infrastructure Platform listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
