// LOOMA PAY — Modular Express Router for Phases 2–9 Platform Domains
// Covers FX & Currency Capabilities, Beneficiaries, Canonical Checkout/Capture/Partial Refunds,
// Enhanced Payment Links, Invoicing & PDFs, Recurring Billing & Jobs, Marketplace Splits,
// Risk/AML & Disputes, Settlements & Treasury, Developer Telemetry/Replay, Virtual Accounts,
// Card Issuing, and Looma Pay Connect Certification.

import { Router, type Request, type Response } from 'express';
import { loomaPayPlatform, type PayUser } from '../core/platform.ts';
import { isSupportedCurrency, type CurrencyCode } from '../core/money.ts';
import { getCurrencyCapabilities } from '../core/currencies.ts';
import { fxEngineService } from '../core/fx.ts';
import { beneficiaryService } from '../core/beneficiaries.ts';
import { enhancedPaymentLinksService } from '../core/paymentLinks.ts';
import { invoicingService, renderInvoicePdfBuffer } from '../core/invoicing.ts';
import { recurringBillingService } from '../core/billing.ts';
import { marketplaceConnectService } from '../core/marketplace.ts';
import { riskComplianceDisputesService } from '../core/riskAndDisputes.ts';
import { settlementsTreasuryService } from '../core/settlements.ts';
import { virtualAccountsService } from '../core/virtualAccounts.ts';
import { cardIssuingService } from '../core/issuing.ts';
import {
  loomaTaxService,
  listSupportedTaxJurisdictions,
  renderTaxInvoicePdfBuffer,
  renderWhtCertificatePdfBuffer,
} from '../core/loomaTax.ts';
import {
  settlementAccountsService,
  listSettlementMarkets,
} from '../core/settlementAccounts.ts';
import {
  buildBusinessStatement,
  renderBusinessStatementCsv,
  renderBusinessStatementPdfBuffer,
  renderBusinessStatementXlsxBuffer,
  STATEMENT_REPORT_TYPES,
  STATEMENT_TRANSACTION_CATEGORIES,
  type StatementReportType,
  type StatementTransactionCategory,
} from '../core/businessStatements.ts';
import { apiTelemetryService, extractClientIp } from '../middleware/rateLimit.ts';
import {
  generateConnectCertificationReport,
  probeConfiguredProviderSandbox,
} from '../connect/certificationHarness.ts';
import type { EnvRecord } from '../connect/connectorRegistry.ts';

export interface PlatformDomainsRouterDeps {
  getAuthenticatedUser: (req: Request) => PayUser | null;
  connectorEnv?: EnvRecord;
  connectorFetch?: typeof globalThis.fetch;
}

export function createPlatformDomainsRouter(deps: PlatformDomainsRouterDeps): Router {
  const router = Router();

  const requireUser = (req: Request, res: Response): PayUser | null => {
    const user = deps.getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return null;
    }
    return user;
  };

  const resolveBusinessForUser = (user: PayUser, explicitBusinessId?: string) => {
    const snap = loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: false });
    if (explicitBusinessId) {
      const biz = snap.businesses.find((b) => b.id === explicitBusinessId);
      if (!biz) return null;
      if (user.adminRole === 'NONE' && biz.ownerUserId !== user.id) return null;
      return biz;
    }
    return snap.businesses.find((b) => b.ownerUserId === user.id) || (user.adminRole !== 'NONE' ? snap.businesses[0] : null);
  };

  // ============================================================================
  // PHASE 2 — MULTI-CURRENCY CAPABILITIES, FX ENGINE & BENEFICIARIES
  // ============================================================================
  router.get('/currencies/capabilities', (_req, res) => {
    return res.json(getCurrencyCapabilities());
  });

  router.get('/fx/status', (_req, res) => {
    return res.json(fxEngineService.getRateProviderStatus());
  });

  router.post('/fx/quotes', async (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const { sourceCurrency, destinationCurrency, sourceAmountMinor, spreadBps, feeBps, ttlSeconds } =
        req.body || {};
      const quote = await fxEngineService.createQuote({
        ownerId: user.id,
        sourceCurrency: String(sourceCurrency || ''),
        destinationCurrency: String(destinationCurrency || ''),
        sourceAmountMinor: BigInt(String(sourceAmountMinor || '0')),
        spreadBps: spreadBps !== undefined ? Number(spreadBps) : undefined,
        feeBps: feeBps !== undefined ? Number(feeBps) : undefined,
        ttlSeconds: ttlSeconds !== undefined ? Number(ttlSeconds) : undefined,
      });
      return res.status(201).json({ quote });
    } catch (err: any) {
      const status = String(err?.message || '').includes('BLOCKED_BY_PROVIDER') ? 503 : 400;
      return res.status(status).json({ error: err?.message || 'Unable to create FX quote.' });
    }
  });

  router.get('/fx/quotes', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const quotes = fxEngineService.listQuotes(user.adminRole !== 'NONE' ? undefined : user.id);
    return res.json({ count: quotes.length, quotes });
  });

  router.get('/fx/quotes/:id', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const quote = fxEngineService.getQuote(String(req.params.id));
    if (!quote) return res.status(404).json({ error: 'FX quote not found.' });
    if (user.adminRole === 'NONE' && quote.ownerId !== user.id) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    return res.json({ quote });
  });

  router.post('/fx/quotes/:id/lock', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const quote = fxEngineService.lockQuote(
        String(req.params.id),
        user.adminRole !== 'NONE' ? undefined : user.id
      );
      return res.json({ quote });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to lock FX quote.' });
    }
  });

  router.post('/fx/conversions', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const { quoteId, sourceAccountId, destinationAccountId } = req.body || {};
      const conversion = fxEngineService.executeConversion({
        platform: loomaPayPlatform,
        quoteId: String(quoteId || ''),
        sourceAccountId: String(sourceAccountId || ''),
        destinationAccountId: String(destinationAccountId || ''),
        ownerId: user.adminRole !== 'NONE' ? undefined : user.id,
      });
      return res.status(201).json({ conversion });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'FX conversion failed.' });
    }
  });

  router.get('/fx/conversions', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const conversions = fxEngineService.listConversions(
      user.adminRole !== 'NONE' ? undefined : user.id
    );
    return res.json({ count: conversions.length, conversions });
  });

  router.post('/fx/conversions/:id/reverse', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to reverse FX conversions.' });
    }
    try {
      const conversion = fxEngineService.reverseConversion({
        platform: loomaPayPlatform,
        conversionId: String(req.params.id),
        reason: String(req.body?.reason || 'Admin FX reversal'),
      });
      return res.json({ conversion });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'FX reversal failed.' });
    }
  });

  router.get('/fx/reconciliation', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    return res.json(fxEngineService.getFxReconciliationSummary());
  });

  // Beneficiaries
  router.get('/beneficiaries', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const list = beneficiaryService.list(user.adminRole !== 'NONE' ? undefined : user.id);
    return res.json({ count: list.length, beneficiaries: list });
  });

  router.post('/beneficiaries', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const { name, rail, currency, countryCode, providerId, destinationIdentifier, bankCode, metadata } =
        req.body || {};
      const beneficiary = beneficiaryService.create({
        ownerType: user.accountType === 'BUSINESS' ? 'BUSINESS' : 'PERSONAL',
        ownerId: user.id,
        name: String(name || ''),
        rail: String(rail || 'MOBILE_MONEY') as any,
        currency: String(currency || ''),
        countryCode: String(countryCode || ''),
        providerId: typeof providerId === 'string' ? providerId : undefined,
        destinationIdentifier: String(destinationIdentifier || ''),
        bankCode: typeof bankCode === 'string' ? bankCode : undefined,
        metadata: typeof metadata === 'object' ? metadata : undefined,
      });
      return res.status(201).json({ beneficiary });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to create beneficiary.' });
    }
  });

  router.post('/beneficiaries/:id/verify', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const beneficiary = beneficiaryService.verify(
        String(req.params.id),
        user.adminRole !== 'NONE' ? undefined : user.id
      );
      return res.json({ beneficiary });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to verify beneficiary.' });
    }
  });

  router.delete('/beneficiaries/:id', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const deleted = beneficiaryService.delete(
        String(req.params.id),
        user.adminRole !== 'NONE' ? undefined : user.id
      );
      return res.json({ deleted });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to delete beneficiary.' });
    }
  });

  // ============================================================================
  // PHASE 3 — CANONICAL CHECKOUT SESSIONS, AUTHORIZE/CAPTURE/VOID, PARTIAL REFUNDS & ENHANCED LINKS
  // ============================================================================
  router.post('/checkout/sessions', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user, req.body?.businessId);
    if (!biz) return res.status(403).json({ error: 'Business account required.' });
    try {
      const currency = String(req.body?.currency || 'GHS').toUpperCase();
      if (!isSupportedCurrency(currency)) {
        return res.status(400).json({ error: `Unsupported currency '${currency}'.` });
      }
      const amountMinor = BigInt(String(req.body?.amountMinor || '0'));
      const intent = loomaPayPlatform.createDeveloperCheckoutForm({
        businessId: biz.id,
        currency,
        amountMinor,
        description: String(req.body?.description || `${biz.displayName} Checkout Session`),
        customerName: typeof req.body?.customerName === 'string' ? req.body.customerName : undefined,
        customerEmail: typeof req.body?.customerEmail === 'string' ? req.body.customerEmail : undefined,
        successUrl: typeof req.body?.successUrl === 'string' ? req.body.successUrl : undefined,
        cancelUrl: typeof req.body?.cancelUrl === 'string' ? req.body.cancelUrl : undefined,
      });
      return res.status(201).json({
        session: intent,
        checkoutUrl: `/checkout/${intent.id}`,
      });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to create checkout session.' });
    }
  });

  router.get('/checkout/sessions/:id', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const intent = loomaPayPlatform.getPaymentIntentById(String(req.params.id));
    if (!intent) return res.status(404).json({ error: 'Checkout session not found.' });
    return res.json({ session: intent });
  });

  router.post('/payment-intents/:id/authorize', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const intent = loomaPayPlatform.authorizePaymentIntent({
        paymentIntentId: String(req.params.id),
        paymentMethod: String(req.body?.paymentMethod || 'CARD_3DS'),
        payerIdentifier: String(req.body?.payerIdentifier || '4242'),
        providerId: typeof req.body?.providerId === 'string' ? req.body.providerId : undefined,
        providerTransactionId:
          typeof req.body?.providerTransactionId === 'string'
            ? req.body.providerTransactionId
            : undefined,
      });
      return res.json({ intent });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Authorization failed.' });
    }
  });

  router.post('/payment-intents/:id/capture', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const captureAmountMinor =
        req.body?.captureAmountMinor !== undefined
          ? BigInt(String(req.body.captureAmountMinor))
          : undefined;
      const result = loomaPayPlatform.captureAuthorizedPaymentIntent({
        paymentIntentId: String(req.params.id),
        captureAmountMinor,
      });
      return res.json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Capture failed.' });
    }
  });

  router.post('/payment-intents/:id/void', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const intent = loomaPayPlatform.voidPaymentIntent(
        String(req.params.id),
        typeof req.body?.reason === 'string' ? req.body.reason : undefined
      );
      return res.json({ intent });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Void failed.' });
    }
  });

  router.post('/payment-intents/:id/refund', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const refundAmountMinor =
        req.body?.amountMinor !== undefined ? BigInt(String(req.body.amountMinor)) : undefined;
      const result = loomaPayPlatform.issuePartialOrFullRefund({
        paymentIntentId: String(req.params.id),
        refundAmountMinor,
        reason: String(req.body?.reason || 'Merchant refund'),
        actorId: user.id,
        ipAddress: extractClientIp(req),
      });
      return res.status(201).json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Refund failed.' });
    }
  });

  // Enhanced Payment Links
  router.get('/links', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    const links = enhancedPaymentLinksService.list(user.adminRole !== 'NONE' ? undefined : biz?.id);
    return res.json({ count: links.length, links });
  });

  router.post('/links', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user, req.body?.businessId);
    if (!biz) return res.status(403).json({ error: 'Business account required.' });
    try {
      const currency = String(req.body?.currency || 'GHS').toUpperCase() as CurrencyCode;
      const snap = loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: false });
      const destAcc =
        snap.accounts.find((a) => a.ownerId === biz.id && a.currency === currency) ||
        snap.accounts.find((a) => a.ownerId === user.id && a.currency === currency);
      if (!destAcc) {
        return res.status(400).json({ error: `No ${currency} settlement account found for this business.` });
      }
      const link = enhancedPaymentLinksService.createLink({
        businessId: biz.id,
        destinationAccountId: destAcc.id,
        title: String(req.body?.title || ''),
        description: typeof req.body?.description === 'string' ? req.body.description : '',
        linkType: (req.body?.linkType || 'FIXED_AMOUNT') as any,
        productId: typeof req.body?.productId === 'string' ? req.body.productId : undefined,
        currency,
        amountMinor:
          req.body?.amountMinor !== undefined && req.body?.amountMinor !== null
            ? BigInt(String(req.body.amountMinor))
            : null,
        minAmountMinor:
          req.body?.minAmountMinor !== undefined ? BigInt(String(req.body.minAmountMinor)) : undefined,
        maxAmountMinor:
          req.body?.maxAmountMinor !== undefined ? BigInt(String(req.body.maxAmountMinor)) : undefined,
        singleUse: Boolean(req.body?.singleUse),
        expiresAt: typeof req.body?.expiresAt === 'string' ? req.body.expiresAt : undefined,
        allowedPaymentMethods: Array.isArray(req.body?.allowedPaymentMethods)
          ? req.body.allowedPaymentMethods
          : undefined,
      });
      return res.status(201).json({ link, publicUrl: `/pay/${link.slug}` });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to create payment link.' });
    }
  });

  router.patch('/links/:id/status', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const link = enhancedPaymentLinksService.toggleActive(
        String(req.params.id),
        Boolean(req.body?.active)
      );
      return res.json({ link });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to update link status.' });
    }
  });

  router.get('/public/links/:slug', (req, res) => {
    const link = enhancedPaymentLinksService.getBySlug(String(req.params.slug), true);
    if (!link) return res.status(404).json({ error: 'Payment link not found.' });
    return res.json({ link });
  });

  router.post('/public/links/:slug/pay', (req, res) => {
    try {
      const result = enhancedPaymentLinksService.completeLinkPayment({
        platform: loomaPayPlatform,
        slug: String(req.params.slug),
        paymentMethod: String(req.body?.paymentMethod || 'MTN_MOMO_GH'),
        payerIdentifier: String(req.body?.payerIdentifier || '+233240000000'),
        customerName: typeof req.body?.customerName === 'string' ? req.body.customerName : undefined,
        customerEmail: typeof req.body?.customerEmail === 'string' ? req.body.customerEmail : undefined,
        customerAmountMinor:
          req.body?.amountMinor !== undefined ? BigInt(String(req.body.amountMinor)) : undefined,
      });
      return res.status(201).json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Payment link settlement failed.' });
    }
  });

  // ============================================================================
  // PHASE 4 — INVOICING & CREDIT NOTES
  // ============================================================================
  router.get('/invoices', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    const invoices = invoicingService.list(user.adminRole !== 'NONE' ? undefined : biz?.id);
    const creditNotes = invoicingService.listCreditNotes(
      user.adminRole !== 'NONE' ? undefined : biz?.id
    );
    return res.json({ count: invoices.length, invoices, creditNotes });
  });

  router.post('/invoices', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user, req.body?.businessId);
    if (!biz) return res.status(403).json({ error: 'Business account required.' });
    try {
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      const items = rawItems.map((it: any) => ({
        description: String(it.description || ''),
        quantity: Number(it.quantity ?? 1),
        unitAmountMinor: BigInt(String(it.unitAmountMinor || '0')),
        taxRateBps: it.taxRateBps !== undefined ? Number(it.taxRateBps) : 0,
      }));
      const invoice = invoicingService.createInvoice({
        businessId: biz.id,
        customerName: String(req.body?.customerName || ''),
        customerEmail: String(req.body?.customerEmail || ''),
        customerPhone: typeof req.body?.customerPhone === 'string' ? req.body.customerPhone : undefined,
        currency: String(req.body?.currency || 'GHS').toUpperCase() as CurrencyCode,
        items,
        discountMinor:
          req.body?.discountMinor !== undefined ? BigInt(String(req.body.discountMinor)) : 0n,
        dueDate: String(
          req.body?.dueDate || new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString()
        ),
        notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
        autoFinalize: Boolean(req.body?.autoFinalize),
      });
      return res.status(201).json({ invoice });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to create invoice.' });
    }
  });

  router.post('/invoices/:id/send', async (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const baseUrl = process.env.PUBLIC_APP_URL || `${req.protocol}://${req.get('host')}`;
      const result = await invoicingService.finalizeAndSend(String(req.params.id), baseUrl);
      return res.json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to finalize/send invoice.' });
    }
  });

  router.post('/invoices/:id/pay', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const result = invoicingService.payInvoice({
        platform: loomaPayPlatform,
        invoiceIdOrToken: String(req.params.id),
        amountMinor:
          req.body?.amountMinor !== undefined ? BigInt(String(req.body.amountMinor)) : undefined,
        paymentMethod: String(req.body?.paymentMethod || 'MTN_MOMO_GH'),
        payerIdentifier: String(req.body?.payerIdentifier || '+233240000000'),
      });
      return res.status(201).json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Invoice payment failed.' });
    }
  });

  router.post('/invoices/:id/void', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      return res.json({ invoice: invoicingService.voidInvoice(String(req.params.id)) });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to void invoice.' });
    }
  });

  router.post('/invoices/:id/uncollectible', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      return res.json({ invoice: invoicingService.markUncollectible(String(req.params.id)) });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to mark uncollectible.' });
    }
  });

  router.post('/invoices/:id/credit-notes', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const result = invoicingService.issueCreditNote({
        invoiceId: String(req.params.id),
        amountMinor: BigInt(String(req.body?.amountMinor || '0')),
        reason: String(req.body?.reason || 'Credit adjustment'),
      });
      return res.status(201).json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to issue credit note.' });
    }
  });

  router.get('/invoices/:id/pdf', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const inv = invoicingService.getById(String(req.params.id));
    if (!inv) return res.status(404).json({ error: 'Invoice not found.' });
    const pdf = renderInvoicePdfBuffer(inv);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${inv.invoiceNumber}.pdf"`);
    return res.send(pdf);
  });

  router.post('/invoices/sweep-overdue', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const transitioned = invoicingService.sweepOverdueInvoices();
    return res.json({ overdueCount: transitioned.length, invoices: transitioned });
  });

  router.get('/public/invoices/:token', (req, res) => {
    const inv = invoicingService.getByPublicToken(String(req.params.token));
    if (!inv) return res.status(404).json({ error: 'Invoice not found.' });
    return res.json({ invoice: inv });
  });

  router.post('/public/invoices/:token/pay', (req, res) => {
    try {
      const result = invoicingService.payInvoice({
        platform: loomaPayPlatform,
        invoiceIdOrToken: String(req.params.token),
        amountMinor:
          req.body?.amountMinor !== undefined ? BigInt(String(req.body.amountMinor)) : undefined,
        paymentMethod: String(req.body?.paymentMethod || 'MTN_MOMO_GH'),
        payerIdentifier: String(req.body?.payerIdentifier || '+233240000000'),
      });
      return res.status(201).json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Invoice payment failed.' });
    }
  });

  router.get('/public/invoices/:token/pdf', (req, res) => {
    const inv = invoicingService.getByPublicToken(String(req.params.token));
    if (!inv) return res.status(404).json({ error: 'Invoice not found.' });
    const pdf = renderInvoicePdfBuffer(inv);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${inv.invoiceNumber}.pdf"`);
    return res.send(pdf);
  });

  // ============================================================================
  // PHASE 5A — RECURRING BILLING, PLANS, PRORATION, USAGE METERING & JOBS
  // ============================================================================
  router.get('/billing/plans', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    const plans = recurringBillingService.listPlans(user.adminRole !== 'NONE' ? undefined : biz?.id);
    return res.json({ count: plans.length, plans });
  });

  router.post('/billing/plans', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user, req.body?.businessId);
    if (!biz) return res.status(403).json({ error: 'Business account required.' });
    try {
      const plan = recurringBillingService.createPlan({
        businessId: biz.id,
        name: String(req.body?.name || ''),
        description: typeof req.body?.description === 'string' ? req.body.description : '',
        pricingModel: (req.body?.pricingModel || 'FLAT') as any,
        currency: String(req.body?.currency || 'GHS').toUpperCase() as CurrencyCode,
        unitAmountMinor: BigInt(String(req.body?.unitAmountMinor || '0')),
        setupFeeMinor:
          req.body?.setupFeeMinor !== undefined ? BigInt(String(req.body.setupFeeMinor)) : 0n,
        interval: (req.body?.interval || 'MONTHLY') as any,
        trialDays: req.body?.trialDays !== undefined ? Number(req.body.trialDays) : 0,
        tiers: Array.isArray(req.body?.tiers) ? req.body.tiers : undefined,
      });
      return res.status(201).json({ plan });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to create billing plan.' });
    }
  });

  router.get('/billing/subscriptions', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    const subscriptions = recurringBillingService.listSubscriptions(
      user.adminRole !== 'NONE' ? undefined : biz?.id
    );
    return res.json({ count: subscriptions.length, subscriptions });
  });

  router.post('/billing/subscriptions', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const result = recurringBillingService.createSubscription({
        planId: String(req.body?.planId || ''),
        customerName: String(req.body?.customerName || ''),
        customerEmail: String(req.body?.customerEmail || ''),
        quantity: req.body?.quantity !== undefined ? Number(req.body.quantity) : 1,
      });
      return res.status(201).json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to create subscription.' });
    }
  });

  router.post('/billing/subscriptions/:id/change-plan', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const result = recurringBillingService.changePlanWithProration({
        subscriptionId: String(req.params.id),
        newPlanId: String(req.body?.newPlanId || ''),
        newQuantity: req.body?.newQuantity !== undefined ? Number(req.body.newQuantity) : undefined,
      });
      return res.json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to change plan.' });
    }
  });

  router.post('/billing/subscriptions/:id/usage', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const result = recurringBillingService.recordUsage({
        subscriptionId: String(req.params.id),
        quantity: Number(req.body?.quantity || 0),
        idempotencyKey: String(
          req.headers['idempotency-key'] || req.body?.idempotencyKey || `${Date.now()}`
        ),
      });
      return res.status(201).json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to record usage.' });
    }
  });

  router.post('/billing/subscriptions/:id/cancel', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const subscription = recurringBillingService.cancelSubscription(
        String(req.params.id),
        req.body?.atPeriodEnd !== false
      );
      return res.json({ subscription });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to cancel subscription.' });
    }
  });

  router.get('/public/billing-portal/:portalToken', (req, res) => {
    const sub = recurringBillingService.getSubscriptionByPortalToken(String(req.params.portalToken));
    if (!sub) return res.status(404).json({ error: 'Billing portal session not found.' });
    const invoices = sub.invoiceIds
      .map((id) => invoicingService.getById(id))
      .filter((i): i is NonNullable<typeof i> => Boolean(i));
    return res.json({ subscription: sub, invoices });
  });

  router.get('/billing/jobs', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const jobs = recurringBillingService.listJobs();
    return res.json({ count: jobs.length, jobs });
  });

  router.post('/billing/jobs/run', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const result = recurringBillingService.runDueJobs({ platform: loomaPayPlatform });
    return res.json(result);
  });

  // ============================================================================
  // PHASE 5B — LOOMA CONNECT MARKETPLACE (CONNECTED ACCOUNTS & SPLIT PAYMENTS)
  // ============================================================================
  router.get('/connected-accounts', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    const accounts = marketplaceConnectService.listConnectedAccounts(
      user.adminRole !== 'NONE' ? undefined : biz?.id
    );
    return res.json({ count: accounts.length, accounts });
  });

  router.post('/connected-accounts', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user, req.body?.platformBusinessId);
    if (!biz) return res.status(403).json({ error: 'Business account required.' });
    try {
      const account = marketplaceConnectService.createConnectedAccount({
        platform: loomaPayPlatform,
        platformBusinessId: biz.id,
        displayName: String(req.body?.displayName || ''),
        email: String(req.body?.email || ''),
        countryCode: String(req.body?.countryCode || 'GH'),
        defaultCurrency: String(req.body?.defaultCurrency || 'GHS').toUpperCase() as CurrencyCode,
        payoutSchedule: (req.body?.payoutSchedule || 'DAILY') as any,
        platformFeeBps:
          req.body?.platformFeeBps !== undefined ? Number(req.body.platformFeeBps) : 250,
      });
      return res.status(201).json({ account });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to create connected account.' });
    }
  });

  router.patch('/connected-accounts/:id/status', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const account = marketplaceConnectService.setConnectedAccountStatus({
        connectedAccountId: String(req.params.id),
        status: String(req.body?.status || 'ACTIVE') as any,
        kycStatus: req.body?.kycStatus ? (String(req.body.kycStatus) as any) : undefined,
      });
      return res.json({ account });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to update connected account.' });
    }
  });

  router.get('/marketplace/splits', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    const splits = marketplaceConnectService.listSplitPayments(
      user.adminRole !== 'NONE' ? undefined : biz?.id
    );
    return res.json({ count: splits.length, splits });
  });

  const findOrProvisionBusinessSettlementWallet = (
    user: PayUser,
    bizId: string,
    currency: CurrencyCode,
    autoCreate: boolean
  ) => {
    const snap = loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: false });
    const existing =
      snap.accounts.find((a) => a.ownerId === bizId && a.currency === currency) ||
      snap.accounts.find((a) => a.ownerId === user.id && a.currency === currency);
    if (existing || !autoCreate || !isSupportedCurrency(currency)) {
      return existing || null;
    }
    return loomaPayPlatform.runAsUser(user.id, () =>
      loomaPayPlatform.createNewAccount({
        ownerType: 'BUSINESS',
        accountType: 'SETTLEMENT',
        currency,
        label: `Marketplace Settlement (${currency})`,
      })
    );
  };

  router.post('/marketplace/splits', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user, req.body?.platformBusinessId);
    if (!biz) return res.status(403).json({ error: 'Business account required.' });
    try {
      const currency = String(req.body?.currency || 'GHS').toUpperCase() as CurrencyCode;
      if (!isSupportedCurrency(currency)) {
        return res.status(400).json({ error: `Unsupported split currency '${currency}'.` });
      }
      const platformWallet = findOrProvisionBusinessSettlementWallet(user, biz.id, currency, true);
      if (!platformWallet) {
        return res.status(400).json({ error: `Platform ${currency} settlement wallet not found.` });
      }
      const allocations = (Array.isArray(req.body?.allocations) ? req.body.allocations : []).map(
        (a: any) => ({
          connectedAccountId: String(a.connectedAccountId || ''),
          grossShareMinor: BigInt(String(a.grossShareMinor || '0')),
          platformFeeBpsOverride:
            a.platformFeeBpsOverride !== undefined ? Number(a.platformFeeBpsOverride) : undefined,
        })
      );
      const split = marketplaceConnectService.executeSplitPayment({
        platform: loomaPayPlatform,
        platformBusinessId: biz.id,
        platformSettlementLedgerId: platformWallet.ledgerAccountId,
        currency,
        reference: String(req.body?.reference || `MKT-${Date.now()}`),
        allocations,
      });
      return res.status(201).json({ split });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Split payment execution failed.' });
    }
  });

  router.post('/marketplace/splits/:id/refund', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const splitRecord = marketplaceConnectService
      .listSplitPayments()
      .find((s) => s.id === String(req.params.id));
    const biz =
      user.adminRole !== 'NONE' && splitRecord
        ? resolveBusinessForUser(user, splitRecord.platformBusinessId)
        : resolveBusinessForUser(user);
    if (!biz) return res.status(403).json({ error: 'Business account required.' });
    try {
      const currency = String(req.body?.currency || splitRecord?.currency || 'GHS').toUpperCase() as CurrencyCode;
      const platformWallet = findOrProvisionBusinessSettlementWallet(user, biz.id, currency, false);
      if (!platformWallet) {
        return res.status(400).json({ error: `Platform ${currency} settlement wallet not found.` });
      }
      const split = marketplaceConnectService.refundSplitPayment({
        platform: loomaPayPlatform,
        splitPaymentId: String(req.params.id),
        platformSettlementLedgerId: platformWallet.ledgerAccountId,
        refundGrossMinor:
          req.body?.refundGrossMinor !== undefined
            ? BigInt(String(req.body.refundGrossMinor))
            : undefined,
        reason: String(req.body?.reason || 'Marketplace split refund'),
      });
      return res.json({ split });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Split refund failed.' });
    }
  });

  router.post('/marketplace/transfers', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz) return res.status(403).json({ error: 'Business account required.' });
    try {
      const currency = String(req.body?.currency || 'GHS').toUpperCase() as CurrencyCode;
      const platformWallet = findOrProvisionBusinessSettlementWallet(user, biz.id, currency, false);
      if (!platformWallet) {
        return res.status(400).json({
          error: `No ${currency} wallet found for your business. Open a ${currency} account in Accounts first.`,
        });
      }
      const transfer = marketplaceConnectService.transferToConnectedAccount({
        platform: loomaPayPlatform,
        platformBusinessId: biz.id,
        sourcePlatformLedgerId: platformWallet.ledgerAccountId,
        connectedAccountId: String(req.body?.connectedAccountId || ''),
        currency,
        amountMinor: BigInt(String(req.body?.amountMinor || '0')),
        description: String(req.body?.description || 'Marketplace payout transfer'),
      });
      return res.status(201).json({ transfer });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Marketplace transfer failed.' });
    }
  });

  // ============================================================================
  // PHASE 6 — RISK/AML, DISPUTES & SETTLEMENT / TREASURY
  // ============================================================================
  router.get('/compliance/screening/status', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    return res.json(riskComplianceDisputesService.getScreeningProviderStatus());
  });

  router.get('/risk/aml-rules', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to inspect AML rules.' });
    }
    return res.json({ rules: riskComplianceDisputesService.listAmlRules() });
  });

  router.post('/risk/aml-rules', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to edit AML rules.' });
    }
    const rule = riskComplianceDisputesService.upsertAmlRule({
      id: typeof req.body?.id === 'string' ? req.body.id : undefined,
      code: String(req.body?.code || `AML_${Date.now()}`),
      name: String(req.body?.name || 'Custom AML Rule'),
      ruleType: String(req.body?.ruleType || 'SINGLE_TX_THRESHOLD') as any,
      thresholdMinor:
        req.body?.thresholdMinor !== undefined ? String(req.body.thresholdMinor) : undefined,
      windowSeconds: req.body?.windowSeconds !== undefined ? Number(req.body.windowSeconds) : undefined,
      maxCount: req.body?.maxCount !== undefined ? Number(req.body.maxCount) : undefined,
      action: (req.body?.action || 'FLAG') as any,
      enabled: req.body?.enabled !== false,
    });
    return res.status(201).json({ rule });
  });

  router.post('/risk/evaluate', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const evaluation = riskComplianceDisputesService.evaluateTransactionRisk({
        subjectId: String(req.body?.subjectId || user.id),
        amountMinor: BigInt(String(req.body?.amountMinor || '0')),
        currency: String(req.body?.currency || 'GHS').toUpperCase() as CurrencyCode,
        recordEvent: req.body?.recordEvent !== false,
      });
      return res.json({ evaluation });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Risk evaluation failed.' });
    }
  });

  router.get('/disputes', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    const disputes = riskComplianceDisputesService.listDisputes(
      user.adminRole !== 'NONE' ? undefined : biz?.id
    );
    return res.json({ count: disputes.length, disputes });
  });

  router.post('/disputes', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const dispute = riskComplianceDisputesService.openDispute({
        platform: loomaPayPlatform,
        paymentIntentId: String(req.body?.paymentIntentId || ''),
        reason: String(req.body?.reason || 'FRAUDULENT'),
        amountMinor:
          req.body?.amountMinor !== undefined ? BigInt(String(req.body.amountMinor)) : undefined,
        chargebackFeeMinor:
          req.body?.chargebackFeeMinor !== undefined
            ? BigInt(String(req.body.chargebackFeeMinor))
            : 0n,
      });
      return res.status(201).json({ dispute });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to open dispute.' });
    }
  });

  router.post('/disputes/:id/evidence', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const dispute = riskComplianceDisputesService.submitEvidence({
        disputeId: String(req.params.id),
        submittedBy: user.email,
        customerCommunication: req.body?.customerCommunication,
        receiptReference: req.body?.receiptReference,
        deliveryProof: req.body?.deliveryProof,
        serviceDescription: req.body?.serviceDescription,
        notes: req.body?.notes,
      });
      return res.json({ dispute });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to submit dispute evidence.' });
    }
  });

  router.post('/disputes/:id/resolve', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to resolve disputes.' });
    }
    try {
      const outcome = String(req.body?.outcome || '').toUpperCase();
      if (outcome !== 'WON' && outcome !== 'LOST') {
        return res.status(400).json({ error: "outcome must be 'WON' or 'LOST'." });
      }
      const dispute = riskComplianceDisputesService.resolveDispute({
        platform: loomaPayPlatform,
        disputeId: String(req.params.id),
        outcome,
      });
      return res.json({ dispute });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to resolve dispute.' });
    }
  });

  // Settlements & Treasury
  router.get('/settlements/batches', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const allBatches = settlementsTreasuryService.listBatches();
    if (user.adminRole !== 'NONE') {
      return res.json({ count: allBatches.length, batches: allBatches });
    }
    const biz = resolveBusinessForUser(user);
    if (!biz) {
      return res.status(403).json({ error: 'Business or Admin access required for settlement batches.' });
    }
    const scoped = allBatches
      .map((b) => ({
        ...b,
        items: b.items.filter((item) => item.businessId === biz.id),
      }))
      .filter((b) => b.items.length > 0);
    return res.json({ count: scoped.length, batches: scoped });
  });

  router.post('/settlements/batches', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to initiate settlement batches.' });
    }
    try {
      const entries = (Array.isArray(req.body?.entries) ? req.body.entries : []).map((e: any) => ({
        businessId: String(e.businessId || ''),
        merchantAccountId: String(e.merchantAccountId || ''),
        grossMinor: BigInt(String(e.grossMinor || '0')),
      }));
      const batch = settlementsTreasuryService.createSettlementBatch({
        platform: loomaPayPlatform,
        currency: String(req.body?.currency || 'GHS').toUpperCase() as CurrencyCode,
        reserveRateBps:
          req.body?.reserveRateBps !== undefined ? Number(req.body.reserveRateBps) : 500,
        entries,
      });
      return res.status(201).json({ batch });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to create settlement batch.' });
    }
  });

  router.post('/settlements/batches/:id/settle', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to mark settlement batches settled.' });
    }
    try {
      const batch = settlementsTreasuryService.markBatchSettled(
        String(req.params.id),
        String(req.body?.partnerSettlementRef || `BANK-${Date.now()}`)
      );
      return res.json({ batch });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to settle batch.' });
    }
  });

  router.post('/settlements/batches/:id/fail-reverse', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to reverse settlement batches.' });
    }
    try {
      const batch = settlementsTreasuryService.failAndReverseBatch({
        platform: loomaPayPlatform,
        batchId: String(req.params.id),
        failureReason: String(req.body?.failureReason || 'Bank payout rejected'),
      });
      return res.json({ batch });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to reverse settlement batch.' });
    }
  });

  router.post('/settlements/reconcile-report', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to reconcile settlement reports.' });
    }
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const report = settlementsTreasuryService.reconcilePartnerReport(rows);
    return res.json({ report });
  });

  router.get('/treasury/liquidity', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required for global treasury liquidity.' });
    }
    return res.json(settlementsTreasuryService.getTreasuryLiquiditySummary(loomaPayPlatform));
  });

  // ============================================================================
  // PHASE 7 — DEVELOPER LOGS, USAGE METERING, WEBHOOK REPLAY & VIRTUAL ACCOUNTS
  // ============================================================================
  router.get('/developer/logs', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const limit = Number(req.query.limit || 50);
    const status = req.query.status as '2xx' | '4xx' | '5xx' | undefined;
    return res.json({ logs: apiTelemetryService.listLogs(limit, status) });
  });

  router.get('/developer/usage', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    return res.json(apiTelemetryService.getUsageMetrics());
  });

  router.post('/developer/webhooks/deliveries/:id/replay', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    try {
      const delivery = loomaPayPlatform.replayWebhookDelivery(
        String(req.params.id),
        user.adminRole !== 'NONE' ? undefined : biz?.id
      );
      return res.status(201).json({ delivery });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to replay webhook delivery.' });
    }
  });

  router.get('/virtual-accounts/status', (_req, res) => {
    return res.json(virtualAccountsService.getPartnerStatus());
  });

  router.get('/virtual-accounts', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const accounts = virtualAccountsService.listAccounts(
      user.adminRole !== 'NONE' ? undefined : user.id
    );
    return res.json({ count: accounts.length, accounts });
  });

  router.post('/virtual-accounts', async (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const account = await virtualAccountsService.issueVirtualAccount({
        platform: loomaPayPlatform,
        ownerType: user.accountType === 'BUSINESS' ? 'BUSINESS' : 'PERSONAL',
        ownerId: user.id,
        financialAccountId: String(req.body?.financialAccountId || ''),
        accountHolderName: String(req.body?.accountHolderName || user.fullName),
        currency: String(req.body?.currency || 'USD').toUpperCase() as CurrencyCode,
        countryCode: String(req.body?.countryCode || 'US'),
      });
      return res.status(201).json({ account });
    } catch (err: any) {
      const status = String(err?.message || '').includes('BLOCKED_BY_PROVIDER') ? 503 : 400;
      return res.status(status).json({ error: err?.message || 'Unable to issue virtual account.' });
    }
  });

  router.post('/virtual-accounts/:id/close', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const targetId = String(req.params.id);
      if (user.adminRole === 'NONE') {
        const owned = virtualAccountsService.listAccounts(user.id).some((a) => a.id === targetId);
        if (!owned) return res.status(403).json({ error: 'Forbidden.' });
      }
      return res.json({ account: virtualAccountsService.closeVirtualAccount(targetId) });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to close virtual account.' });
    }
  });

  router.post('/webhooks/virtual-accounts/deposit', (req, res) => {
    try {
      const signatureHex = String(req.headers['x-partner-signature'] || '');
      const rawBody =
        typeof (req as any).rawBody === 'string'
          ? (req as any).rawBody
          : JSON.stringify(req.body || {});
      const result = virtualAccountsService.processVerifiedDepositWebhook({
        platform: loomaPayPlatform,
        rawBody,
        signatureHex,
        payload: req.body,
      });
      return res.json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Invalid virtual account deposit webhook.' });
    }
  });

  // ============================================================================
  // PHASE 8 — CARD ISSUING & CONNECT CERTIFICATION HARNESS
  // ============================================================================
  router.get('/issuing/status', (_req, res) => {
    return res.json(cardIssuingService.getPartnerStatus());
  });

  router.get('/issuing/cardholders', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const cardholders = cardIssuingService.listCardholders(
      user.adminRole !== 'NONE' ? undefined : user.id
    );
    return res.json({ count: cardholders.length, cardholders });
  });

  router.post('/issuing/cardholders', async (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const userProfile = loomaPayPlatform.runAsUser(user.id, () =>
        loomaPayPlatform.getCurrentUser().financialProfile
      );
      const biz = resolveBusinessForUser(user);
      const cardholder = await cardIssuingService.createCardholder({
        ownerType: user.accountType === 'BUSINESS' ? 'BUSINESS' : 'PERSONAL',
        ownerId: user.id,
        fullName: String(req.body?.fullName || '').trim() || String(user.fullName || '').trim(),
        email: String(req.body?.email || '').trim() || String(user.email || '').trim(),
        phone: String(req.body?.phone || '').trim() || String(user.phone || '').trim(),
        countryCode: String(req.body?.countryCode || '').trim() || String(user.countryCode || '').trim() || 'GH',
        kycVerified:
          userProfile?.kycStatus === 'APPROVED' ||
          biz?.kybStatus === 'APPROVED' ||
          Boolean(req.body?.kycVerified),
      });
      return res.status(201).json({ cardholder });
    } catch (err: any) {
      const status = String(err?.message || '').includes('BLOCKED_BY_PROVIDER') ? 503 : 400;
      return res.status(status).json({ error: err?.message || 'Unable to create cardholder.' });
    }
  });

  router.get('/issuing/cards', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const cards = cardIssuingService.listCards(user.adminRole !== 'NONE' ? undefined : user.id);
    return res.json({ count: cards.length, cards });
  });

  router.post('/issuing/cards', async (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const card = await cardIssuingService.issueCard({
        platform: loomaPayPlatform,
        cardholderId: String(req.body?.cardholderId || ''),
        fundingAccountId: String(req.body?.fundingAccountId || ''),
        cardType: (req.body?.cardType || 'VIRTUAL') as any,
        brand: (req.body?.brand || 'VISA') as any,
        currency: String(req.body?.currency || 'USD').toUpperCase() as CurrencyCode,
        spendingLimitMinor: BigInt(String(req.body?.spendingLimitMinor || '0')),
        spendingInterval: (req.body?.spendingInterval || 'MONTHLY') as any,
        allowedMccs: Array.isArray(req.body?.allowedMccs) ? req.body.allowedMccs : undefined,
        blockedMccs: Array.isArray(req.body?.blockedMccs) ? req.body.blockedMccs : undefined,
      });
      return res.status(201).json({ card });
    } catch (err: any) {
      const status = String(err?.message || '').includes('BLOCKED_BY_PROVIDER') ? 503 : 400;
      return res.status(status).json({ error: err?.message || 'Unable to issue card.' });
    }
  });

  router.patch('/issuing/cards/:id/status', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const targetId = String(req.params.id);
      if (user.adminRole === 'NONE') {
        const owned = cardIssuingService.listCards(user.id).some((c) => c.id === targetId);
        if (!owned) return res.status(403).json({ error: 'Forbidden.' });
      }
      const card = cardIssuingService.updateCardStatus(
        targetId,
        String(req.body?.status || 'FROZEN') as any
      );
      return res.json({ card });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to update card status.' });
    }
  });

  router.patch('/issuing/cards/:id/controls', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const targetId = String(req.params.id);
      if (user.adminRole === 'NONE') {
        const owned = cardIssuingService.listCards(user.id).some((c) => c.id === targetId);
        if (!owned) return res.status(403).json({ error: 'Forbidden.' });
      }
      const card = cardIssuingService.updateCardControls({
        cardId: targetId,
        spendingLimitMinor:
          req.body?.spendingLimitMinor !== undefined
            ? BigInt(String(req.body.spendingLimitMinor))
            : undefined,
        allowedMccs: Array.isArray(req.body?.allowedMccs) ? req.body.allowedMccs : undefined,
        blockedMccs: Array.isArray(req.body?.blockedMccs) ? req.body.blockedMccs : undefined,
      });
      return res.json({ card });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to update card controls.' });
    }
  });

  router.post('/issuing/authorizations/jit', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const result = cardIssuingService.handleJitAuthorization({
        platform: loomaPayPlatform,
        cardId: String(req.body?.cardId || ''),
        partnerAuthId: String(req.body?.partnerAuthId || `pauth_${Date.now()}`),
        merchantName: String(req.body?.merchantName || ''),
        merchantMcc: String(req.body?.merchantMcc || '5999'),
        currency: String(req.body?.currency || 'USD').toUpperCase() as CurrencyCode,
        amountMinor: BigInt(String(req.body?.amountMinor || '0')),
      });
      return res.json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'JIT card authorization failed.' });
    }
  });

  router.post('/issuing/authorizations/:id/settle', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const authorization = cardIssuingService.settleAuthorization({
        platform: loomaPayPlatform,
        authorizationId: String(req.params.id),
        settleAmountMinor:
          req.body?.settleAmountMinor !== undefined
            ? BigInt(String(req.body.settleAmountMinor))
            : undefined,
      });
      return res.json({ authorization });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Authorization settlement failed.' });
    }
  });

  router.post('/issuing/authorizations/:id/reverse', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    try {
      const authorization = cardIssuingService.reverseAuthorization({
        platform: loomaPayPlatform,
        authorizationId: String(req.params.id),
      });
      return res.json({ authorization });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Authorization reversal failed.' });
    }
  });

  // Connect Certification & Sandbox Probe Harness
  router.get('/connect/certification/report', (_req, res) => {
    return res.json(generateConnectCertificationReport(deps.connectorEnv ?? process.env));
  });

  router.post('/connect/certification/probe/:providerId', async (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to execute Connect sandbox probes.' });
    }
    const report = await probeConfiguredProviderSandbox({
      providerId: String(req.params.providerId || '').toLowerCase(),
      env: deps.connectorEnv ?? process.env,
      fetch: deps.connectorFetch,
    });
    const status = report.status === 'BLOCKED_BY_PROVIDER' ? 503 : 200;
    return res.status(status).json(report);
  });

  // ============================================================================
  // LOOMA TAX ENGINE ROUTES (/v1/tax/* — Level 1 Dev / Level 2 Admin / Level 3 Business)
  // ============================================================================
  const canConfigureTaxPlatform = (user: PayUser) =>
    user.adminRole !== 'NONE' || user.accountType === 'BUSINESS';

  router.get('/tax/status', (_req, res) => {
    return res.json(loomaTaxService.getProviderStatus());
  });

  router.get('/tax/architecture', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    return res.json(loomaTaxService.getArchitectureOverview());
  });

  router.get('/tax/jurisdictions', (_req, res) => {
    const jurisdictions = listSupportedTaxJurisdictions();
    return res.json({ count: jurisdictions.length, jurisdictions });
  });

  // Level 1 & 2: Calculation Policies
  router.get('/tax/policies', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    return res.json({ policy: loomaTaxService.getPolicy() });
  });

  router.patch('/tax/policies', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (!canConfigureTaxPlatform(user)) {
      return res.status(403).json({
        error: 'Developer or Admin access required to modify Looma Tax calculation policies.',
      });
    }
    try {
      const policy = loomaTaxService.updatePolicy(
        {
          ...(req.body?.roundingMode !== undefined
            ? { roundingMode: String(req.body.roundingMode).toUpperCase() as any }
            : {}),
          ...(req.body?.defaultTaxBehavior !== undefined
            ? { defaultTaxBehavior: String(req.body.defaultTaxBehavior).toUpperCase() as any }
            : {}),
          ...(req.body?.enforceStrictZeroFallback !== undefined
            ? { enforceStrictZeroFallback: Boolean(req.body.enforceStrictZeroFallback) }
            : {}),
          ...(req.body?.requireVerifiedTaxIdForReverseCharge !== undefined
            ? {
                requireVerifiedTaxIdForReverseCharge: Boolean(
                  req.body.requireVerifiedTaxIdForReverseCharge
                ),
              }
            : {}),
          ...(req.body?.autoApplyApprovedExemptions !== undefined
            ? { autoApplyApprovedExemptions: Boolean(req.body.autoApplyApprovedExemptions) }
            : {}),
          ...(req.body?.autoRecordWhtLiability !== undefined
            ? { autoRecordWhtLiability: Boolean(req.body.autoRecordWhtLiability) }
            : {}),
        },
        user.id,
        user.adminRole !== 'NONE' ? 'LEVEL_2_ADMIN' : 'LEVEL_1_DEV'
      );
      return res.json({ policy });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to update tax policy.' });
    }
  });

  // Module 6: Tax Provider Integrations (Level 1 binds env-var refs, Level 2 enables/disables)
  router.get('/tax/providers', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (!canConfigureTaxPlatform(user)) {
      return res.status(403).json({ error: 'Developer or Admin access required.' });
    }
    const providers = loomaTaxService.listProviderIntegrations();
    return res.json({ count: providers.length, providers });
  });

  router.post('/tax/providers', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (!canConfigureTaxPlatform(user)) {
      return res.status(403).json({
        error: 'Developer or Admin privileges required to register tax provider credential bindings.',
      });
    }
    try {
      const integration = loomaTaxService.configureProviderIntegration({
        providerCode: String(req.body?.providerCode || '').toUpperCase() as any,
        displayName: String(req.body?.displayName || ''),
        environment: String(req.body?.environment || 'SANDBOX').toUpperCase() as any,
        endpointUrl: String(req.body?.endpointUrl || ''),
        credentialEnvVarName: String(req.body?.credentialEnvVarName || ''),
        webhookSecretEnvVarName:
          typeof req.body?.webhookSecretEnvVarName === 'string'
            ? req.body.webhookSecretEnvVarName
            : undefined,
        supportedRegions: Array.isArray(req.body?.supportedRegions)
          ? req.body.supportedRegions.map((r: any) => String(r).toUpperCase())
          : undefined,
        enabled: req.body?.enabled !== false,
        actorUserId: user.id,
      });
      return res.status(201).json({ integration });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to register tax provider.' });
    }
  });

  router.post('/tax/providers/:code/verify', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (!canConfigureTaxPlatform(user)) {
      return res.status(403).json({ error: 'Developer or Admin privileges required.' });
    }
    try {
      const integration = loomaTaxService.verifyProviderIntegration(
        String(req.params.code || '').toUpperCase() as any,
        deps.connectorEnv ?? process.env,
        user.id
      );
      return res.json({ integration });
    } catch (err: any) {
      const msg = String(err?.message || 'Provider verification failed.');
      return res.status(msg.includes('BLOCKED_BY_PROVIDER') ? 503 : 400).json({ error: msg });
    }
  });

  router.patch('/tax/providers/:code/status', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to enable or disable tax providers.' });
    }
    try {
      const integration = loomaTaxService.setProviderIntegrationEnabled(
        String(req.params.code || '').toUpperCase() as any,
        Boolean(req.body?.enabled),
        user.id
      );
      return res.json({ integration });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to update tax provider status.' });
    }
  });

  // Level 1 Developer Tax Webhooks
  router.get('/tax/webhooks', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (!canConfigureTaxPlatform(user)) {
      return res.status(403).json({ error: 'Developer or Admin privileges required.' });
    }
    const webhooks = loomaTaxService.listTaxWebhooks();
    return res.json({ count: webhooks.length, webhooks });
  });

  router.post('/tax/webhooks', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (!canConfigureTaxPlatform(user)) {
      return res.status(403).json({ error: 'Developer or Admin privileges required.' });
    }
    try {
      const webhook = loomaTaxService.configureTaxWebhook({
        id: typeof req.body?.id === 'string' ? req.body.id : undefined,
        url: String(req.body?.url || ''),
        subscribedEvents: Array.isArray(req.body?.subscribedEvents)
          ? req.body.subscribedEvents.map((e: any) => String(e))
          : [],
        secretEnvVarName:
          typeof req.body?.secretEnvVarName === 'string' ? req.body.secretEnvVarName : undefined,
        active: req.body?.active !== false,
        actorUserId: user.id,
      });
      return res.status(201).json({ webhook });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to configure tax webhook.' });
    }
  });

  // Modules 1, 2, 3: Tax Rules
  router.get('/tax/rules', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const rules = loomaTaxService.listTaxRules();
    return res.json({ count: rules.length, rules });
  });

  router.post('/tax/rules', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to configure Looma Tax rules.' });
    }
    try {
      const rule = loomaTaxService.upsertTaxRule({
        id: typeof req.body?.id === 'string' ? req.body.id : undefined,
        countryCode: String(req.body?.countryCode || ''),
        subdivisionCode:
          typeof req.body?.subdivisionCode === 'string' ? req.body.subdivisionCode : undefined,
        localJurisdictionCode:
          typeof req.body?.localJurisdictionCode === 'string'
            ? req.body.localJurisdictionCode
            : undefined,
        taxName: String(req.body?.taxName || ''),
        taxType: String(req.body?.taxType || 'VAT').toUpperCase() as any,
        rateBps: Number(req.body?.rateBps),
        productCategory: String(req.body?.productCategory || 'GENERAL').toUpperCase() as any,
        reverseChargeB2B: Boolean(req.body?.reverseChargeB2B),
        taxAuthority: String(req.body?.taxAuthority || ''),
        providerCode: req.body?.providerCode
          ? (String(req.body.providerCode).toUpperCase() as any)
          : undefined,
        active: req.body?.active !== false,
        actorUserId: user.id,
        level: 'LEVEL_2_ADMIN',
      });
      return res.status(201).json({ rule });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to save tax rule.' });
    }
  });

  router.patch('/tax/rules/:id/status', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to update tax rule status.' });
    }
    try {
      const rule = loomaTaxService.setTaxRuleActive(
        String(req.params.id),
        Boolean(req.body?.active),
        user.id
      );
      return res.json({ rule });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to update tax rule.' });
    }
  });

  // Module 1: Calculate & Commit
  router.post('/tax/calculate', async (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user, req.body?.businessId);
    try {
      const calculation = await loomaTaxService.calculateTax({
        countryCode: String(req.body?.countryCode || ''),
        subdivisionCode:
          typeof req.body?.subdivisionCode === 'string' ? req.body.subdivisionCode : undefined,
        localJurisdictionCode:
          typeof req.body?.localJurisdictionCode === 'string'
            ? req.body.localJurisdictionCode
            : undefined,
        currency: String(req.body?.currency || ''),
        amountMinor: BigInt(String(req.body?.amountMinor || '0')),
        productCategory: req.body?.productCategory
          ? (String(req.body.productCategory).toUpperCase() as any)
          : undefined,
        taxBehavior: req.body?.taxBehavior
          ? (String(req.body.taxBehavior).toUpperCase() as any)
          : undefined,
        customerTaxId:
          typeof req.body?.customerTaxId === 'string' ? req.body.customerTaxId : undefined,
        businessId: biz?.id,
      });
      return res.json({ calculation });
    } catch (err: any) {
      const msg = String(err?.message || 'Tax calculation failed.');
      const status = msg.includes('TAX_JURISDICTION_NOT_CONFIGURED') ? 422 : 400;
      return res.status(status).json({ error: msg });
    }
  });

  router.post('/tax/transactions', async (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user, req.body?.businessId);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required to commit tax transactions.' });
    }
    try {
      const transaction = await loomaTaxService.commitTaxTransaction({
        businessId: biz?.id || String(req.body?.businessId || `admin_${user.id}`),
        reference: typeof req.body?.reference === 'string' ? req.body.reference : undefined,
        countryCode: String(req.body?.countryCode || ''),
        subdivisionCode:
          typeof req.body?.subdivisionCode === 'string' ? req.body.subdivisionCode : undefined,
        localJurisdictionCode:
          typeof req.body?.localJurisdictionCode === 'string'
            ? req.body.localJurisdictionCode
            : undefined,
        currency: String(req.body?.currency || ''),
        amountMinor: BigInt(String(req.body?.amountMinor || '0')),
        productCategory: req.body?.productCategory
          ? (String(req.body.productCategory).toUpperCase() as any)
          : undefined,
        taxBehavior: req.body?.taxBehavior
          ? (String(req.body.taxBehavior).toUpperCase() as any)
          : undefined,
        customerTaxId:
          typeof req.body?.customerTaxId === 'string' ? req.body.customerTaxId : undefined,
        actorUserId: user.id,
      });
      return res.status(201).json({ transaction });
    } catch (err: any) {
      const msg = String(err?.message || 'Unable to commit tax transaction.');
      const status = msg.includes('TAX_JURISDICTION_NOT_CONFIGURED') ? 422 : 400;
      return res.status(status).json({ error: msg });
    }
  });

  router.post('/tax/transactions/:id/reverse', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    try {
      const transaction = loomaTaxService.reverseTaxTransaction({
        transactionId: String(req.params.id),
        reason: String(req.body?.reason || 'Refund / Credit Note'),
        businessId: user.adminRole !== 'NONE' ? undefined : biz?.id,
        actorUserId: user.id,
      });
      return res.json({ transaction });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to reverse tax transaction.' });
    }
  });

  router.get('/tax/transactions', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    const transactions = loomaTaxService.listTransactions(
      user.adminRole !== 'NONE' ? undefined : biz?.id
    );
    return res.json({ count: transactions.length, transactions });
  });

  // Failed Calculations & Module 7 Audit Trail
  router.get('/tax/failed-calculations', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    const failures = loomaTaxService.listFailedCalculations(
      user.adminRole !== 'NONE' ? undefined : biz?.id
    );
    return res.json({ count: failures.length, failures });
  });

  router.get('/tax/audit-trail', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    const events = loomaTaxService.listAuditTrail(
      user.adminRole !== 'NONE' ? undefined : { businessId: biz?.id }
    );
    return res.json({ count: events.length, events });
  });

  // Module 4: Tax Invoice Engine & Credit Notes + PDF
  router.get('/tax/invoices', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    const scopedId = user.adminRole !== 'NONE' ? undefined : biz?.id;
    const invoices = loomaTaxService.listTaxInvoices(scopedId);
    const creditNotes = loomaTaxService.listTaxCreditNotes(scopedId);
    return res.json({ count: invoices.length, invoices, creditNotes });
  });

  router.post('/tax/invoices', async (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user, req.body?.businessId);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required to issue tax invoices.' });
    }
    try {
      const itemsRaw = Array.isArray(req.body?.items) ? req.body.items : [];
      const invoice = await loomaTaxService.createTaxInvoice({
        businessId: biz?.id || String(req.body?.businessId || `admin_${user.id}`),
        issuerName: String(
          req.body?.issuerName || biz?.displayName || biz?.legalEntityName || user.fullName
        ),
        issuerTaxId: typeof req.body?.issuerTaxId === 'string' ? req.body.issuerTaxId : undefined,
        customerName: String(req.body?.customerName || ''),
        customerEmail:
          typeof req.body?.customerEmail === 'string' ? req.body.customerEmail : undefined,
        customerTaxId:
          typeof req.body?.customerTaxId === 'string' ? req.body.customerTaxId : undefined,
        countryCode: String(req.body?.countryCode || ''),
        subdivisionCode:
          typeof req.body?.subdivisionCode === 'string' ? req.body.subdivisionCode : undefined,
        currency: String(req.body?.currency || ''),
        taxBehavior: req.body?.taxBehavior
          ? (String(req.body.taxBehavior).toUpperCase() as any)
          : undefined,
        notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
        items: itemsRaw.map((item: any) => ({
          description: String(item?.description || ''),
          quantity: Number(item?.quantity || 1),
          unitAmountMinor: BigInt(String(item?.unitAmountMinor || '0')),
          productCategory: item?.productCategory
            ? (String(item.productCategory).toUpperCase() as any)
            : 'GENERAL',
        })),
        actorUserId: user.id,
      });
      return res.status(201).json({ invoice });
    } catch (err: any) {
      const msg = String(err?.message || 'Unable to issue tax invoice.');
      const status = msg.includes('TAX_JURISDICTION_NOT_CONFIGURED') ? 422 : 400;
      return res.status(status).json({ error: msg });
    }
  });

  router.get('/tax/invoices/:id/pdf', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    const invoice = loomaTaxService.getTaxInvoice(String(req.params.id));
    if (!invoice) {
      return res.status(404).json({ error: 'Tax invoice not found.' });
    }
    if (user.adminRole === 'NONE' && (!biz || invoice.businessId !== biz.id)) {
      return res.status(403).json({ error: 'Forbidden: tax invoice belongs to another business.' });
    }
    const pdfBuffer = renderTaxInvoicePdfBuffer(invoice);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${invoice.invoiceNumber}.pdf"`);
    return res.send(pdfBuffer);
  });

  router.post('/tax/invoices/:id/credit-notes', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    try {
      const creditNote = loomaTaxService.issueTaxCreditNote({
        invoiceId: String(req.params.id),
        businessId: user.adminRole !== 'NONE' ? undefined : biz?.id,
        reason: String(req.body?.reason || 'Tax invoice credit note'),
        actorUserId: user.id,
      });
      return res.status(201).json({ creditNote });
    } catch (err: any) {
      const msg = String(err?.message || 'Unable to issue tax credit note.');
      return res.status(msg.startsWith('Forbidden') ? 403 : 400).json({ error: msg });
    }
  });

  // Module 5: Reporting Engine (Liability + Period Summary + CSV Download)
  router.get('/tax/reports/liability', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    const report = loomaTaxService.getTaxLiabilityReport(
      user.adminRole !== 'NONE' ? undefined : biz?.id
    );
    return res.json(report);
  });

  router.get('/tax/reports/summary', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    const rawPeriod = String(req.query?.period || 'MONTHLY').toUpperCase();
    const period = (['DAILY', 'MONTHLY', 'QUARTERLY', 'ANNUAL'].includes(rawPeriod)
      ? rawPeriod
      : 'MONTHLY') as any;
    const report = loomaTaxService.getPeriodTaxReport({
      businessId: user.adminRole !== 'NONE' ? undefined : biz?.id,
      period,
    });
    return res.json(report);
  });

  router.get('/tax/reports/export.csv', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    const rawPeriod = String(req.query?.period || 'MONTHLY').toUpperCase();
    const period = (['DAILY', 'MONTHLY', 'QUARTERLY', 'ANNUAL'].includes(rawPeriod)
      ? rawPeriod
      : 'MONTHLY') as any;
    const csv = loomaTaxService.exportTaxReportCsv(
      user.adminRole !== 'NONE' ? undefined : biz?.id,
      period
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="looma-tax-${period.toLowerCase()}.csv"`);
    return res.send(csv);
  });

  // Module 8: Tax Exemption Management
  router.get('/tax/exemptions', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    const exemptions = loomaTaxService.listExemptions(
      user.adminRole !== 'NONE' ? undefined : biz?.id
    );
    return res.json({ count: exemptions.length, exemptions });
  });

  router.post('/tax/exemptions', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user, req.body?.businessId);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required to submit tax exemptions.' });
    }
    try {
      const exemption = loomaTaxService.submitExemption({
        businessId: biz?.id || String(req.body?.businessId || `admin_${user.id}`),
        countryCode: String(req.body?.countryCode || ''),
        customerTaxId:
          typeof req.body?.customerTaxId === 'string' ? req.body.customerTaxId : undefined,
        productCategory: req.body?.productCategory
          ? (String(req.body.productCategory).toUpperCase() as any)
          : 'ALL',
        exemptionReason: String(req.body?.exemptionReason || ''),
        certificateNumber: String(req.body?.certificateNumber || ''),
        evidenceReference: String(req.body?.evidenceReference || ''),
        expiresAt: typeof req.body?.expiresAt === 'string' ? req.body.expiresAt : undefined,
        submittedByUserId: user.id,
      });
      return res.status(201).json({ exemption });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to submit tax exemption.' });
    }
  });

  router.patch('/tax/exemptions/:id/review', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to approve or revoke tax exemptions.' });
    }
    try {
      const decision = String(req.body?.decision || '').toUpperCase();
      if (decision !== 'APPROVED' && decision !== 'REVOKED') {
        return res.status(400).json({ error: "decision must be 'APPROVED' or 'REVOKED'." });
      }
      const exemption = loomaTaxService.reviewExemption({
        exemptionId: String(req.params.id),
        decision,
        reviewedByUserId: user.id,
        reviewNotes: typeof req.body?.reviewNotes === 'string' ? req.body.reviewNotes : undefined,
      });
      return res.json({ exemption });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to review tax exemption.' });
    }
  });

  // Module 9: Withholding Tax (WHT) Engine
  router.get('/tax/wht/rules', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const rules = loomaTaxService.listWhtRules();
    return res.json({ count: rules.length, rules });
  });

  router.post('/tax/wht/rules', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to configure WHT rules.' });
    }
    try {
      const rule = loomaTaxService.upsertWhtRule({
        id: typeof req.body?.id === 'string' ? req.body.id : undefined,
        countryCode: String(req.body?.countryCode || ''),
        incomeType: String(req.body?.incomeType || 'SERVICES').toUpperCase() as any,
        taxName: String(req.body?.taxName || ''),
        rateBps: Number(req.body?.rateBps),
        taxAuthority: String(req.body?.taxAuthority || ''),
        active: req.body?.active !== false,
        actorUserId: user.id,
      });
      return res.status(201).json({ rule });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to save WHT rule.' });
    }
  });

  router.patch('/tax/wht/rules/:id/status', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to update WHT rule status.' });
    }
    try {
      const rule = loomaTaxService.setWhtRuleActive(
        String(req.params.id),
        Boolean(req.body?.active),
        user.id
      );
      return res.json({ rule });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to update WHT rule.' });
    }
  });

  router.get('/tax/wht/certificates', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    const certificates = loomaTaxService.listWhtCertificates(
      user.adminRole !== 'NONE' ? undefined : biz?.id
    );
    return res.json({ count: certificates.length, certificates });
  });

  router.post('/tax/wht/certificates', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user, req.body?.businessId);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required to issue WHT certificates.' });
    }
    try {
      const certificate = loomaTaxService.calculateAndIssueWhtCertificate({
        businessId: biz?.id || String(req.body?.businessId || `admin_${user.id}`),
        vendorName: String(req.body?.vendorName || ''),
        vendorTaxId: String(req.body?.vendorTaxId || ''),
        countryCode: String(req.body?.countryCode || ''),
        incomeType: String(req.body?.incomeType || 'SERVICES').toUpperCase() as any,
        currency: String(req.body?.currency || ''),
        grossAmountMinor: BigInt(String(req.body?.grossAmountMinor || '0')),
        paymentReference:
          typeof req.body?.paymentReference === 'string' ? req.body.paymentReference : undefined,
        actorUserId: user.id,
      });
      return res.status(201).json({ certificate });
    } catch (err: any) {
      const msg = String(err?.message || 'Unable to calculate/issue WHT certificate.');
      const status = msg.includes('WHT_RULE_NOT_CONFIGURED') ? 422 : 400;
      return res.status(status).json({ error: msg });
    }
  });

  router.get('/tax/wht/certificates/:id/pdf', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    const cert = loomaTaxService.getWhtCertificate(String(req.params.id));
    if (!cert) {
      return res.status(404).json({ error: 'WHT certificate not found.' });
    }
    if (user.adminRole === 'NONE' && (!biz || cert.businessId !== biz.id)) {
      return res.status(403).json({ error: 'Forbidden: WHT certificate belongs to another business.' });
    }
    const pdfBuffer = renderWhtCertificatePdfBuffer(cert);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${cert.certificateNumber}.pdf"`);
    return res.send(pdfBuffer);
  });

  // Module 10: Tax Reconciliation
  router.get('/tax/reconciliations', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    const runs = loomaTaxService.listReconciliationRuns(
      user.adminRole !== 'NONE' ? undefined : biz?.id
    );
    return res.json({ count: runs.length, runs });
  });

  router.post('/tax/reconciliations/run', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user, req.body?.businessId);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    const snap = loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: false });
    const run = loomaTaxService.runTaxReconciliation({
      paymentIntents: snap.paymentIntents.map((pi) => ({
        id: pi.id,
        reference: pi.transactionReference || pi.orderReference || pi.id,
        merchantBusinessId: pi.merchantBusinessId,
        status: pi.status,
        amountMinor: pi.amountMinor ?? '0',
        currency: pi.currency,
      })),
      businessId: user.adminRole !== 'NONE' ? undefined : biz?.id,
      actorUserId: user.id,
    });
    return res.status(201).json({ run });
  });

  // Module 11: Tax Calendar & Notifications
  router.get('/tax/calendar', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    const deadlines = loomaTaxService.listCalendarDeadlines(
      user.adminRole !== 'NONE' ? undefined : biz?.id
    );
    return res.json({ count: deadlines.length, deadlines });
  });

  router.post('/tax/calendar', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user, req.body?.businessId);
    if (!canConfigureTaxPlatform(user)) {
      return res.status(403).json({ error: 'Business, Developer, or Admin access required.' });
    }
    try {
      const deadline = loomaTaxService.upsertCalendarDeadline({
        id: typeof req.body?.id === 'string' ? req.body.id : undefined,
        countryCode: String(req.body?.countryCode || ''),
        filingType: String(req.body?.filingType || 'MONTHLY_VAT_RETURN').toUpperCase() as any,
        frequency: String(req.body?.frequency || 'MONTHLY').toUpperCase() as any,
        dueDate: String(req.body?.dueDate || ''),
        authority: String(req.body?.authority || ''),
        businessId: user.adminRole !== 'NONE' ? (req.body?.businessId || null) : biz?.id || null,
        status: req.body?.status === 'FILED' ? 'FILED' : 'UPCOMING',
        notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
        actorUserId: user.id,
        level: user.adminRole !== 'NONE' ? 'LEVEL_2_ADMIN' : 'LEVEL_3_BUSINESS',
      });
      return res.status(201).json({ deadline });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to save calendar deadline.' });
    }
  });

  router.get('/tax/calendar/notifications', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    const notifications = loomaTaxService.evaluateCalendarNotifications({
      businessId: user.adminRole !== 'NONE' ? undefined : biz?.id,
      asOfDate: typeof req.query?.asOfDate === 'string' ? req.query.asOfDate : undefined,
      warnWithinDays: req.query?.warnWithinDays ? Number(req.query.warnWithinDays) : 14,
    });
    return res.json({ count: notifications.length, notifications });
  });

  // Module 12: Tax Filing Integration
  router.get('/tax/filings', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    const filings = loomaTaxService.listFilingSubmissions(
      user.adminRole !== 'NONE' ? undefined : biz?.id
    );
    return res.json({ count: filings.length, filings });
  });

  router.post('/tax/filings', async (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const biz = resolveBusinessForUser(user, req.body?.businessId);
    if (!biz && user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Business or Admin access required.' });
    }
    try {
      const filing = await loomaTaxService.submitElectronicFiling({
        businessId: biz?.id || String(req.body?.businessId || `admin_${user.id}`),
        countryCode: String(req.body?.countryCode || ''),
        filingType: String(req.body?.filingType || 'MONTHLY_VAT_RETURN').toUpperCase() as any,
        periodLabel: String(req.body?.periodLabel || ''),
        taxAuthority: String(req.body?.taxAuthority || ''),
        currency: String(req.body?.currency || ''),
        submittedByUserId: user.id,
      });
      return res.status(201).json({ filing });
    } catch (err: any) {
      const msg = String(err?.message || 'Electronic tax filing failed.');
      const status = msg.includes('BLOCKED_BY_PROVIDER') ? 503 : 400;
      return res.status(status).json({ error: msg });
    }
  });

  // ============================================================================
  // SAFEGUARDED SETTLEMENT ACCOUNTS & ROUTING ROUTES (/v1/settlement-accounts/*)
  // ============================================================================
  router.get('/settlement-accounts/status', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required for Settlement Accounts.' });
    }
    return res.json(settlementAccountsService.getStatusSummary());
  });

  router.get('/settlement-accounts/markets', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required for Settlement Markets.' });
    }
    const markets = listSettlementMarkets();
    const coverage = settlementAccountsService.listCountrySettlementCoverage();
    return res.json({ count: markets.length, markets, coverage });
  });

  router.get('/settlement-accounts', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to view settlement accounts.' });
    }
    const accounts = settlementAccountsService.listSettlementAccounts();
    const routes = settlementAccountsService.listCountryRoutes();
    return res.json({ count: accounts.length, accounts, routes });
  });

  router.post('/settlement-accounts', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to register settlement accounts.' });
    }
    try {
      const account = settlementAccountsService.registerSettlementAccount({
        poolCode: String(req.body?.poolCode || ''),
        poolName: String(req.body?.poolName || ''),
        regionGroup: String(req.body?.regionGroup || '').toUpperCase() as any,
        currency: String(req.body?.currency || '').toUpperCase(),
        safeguardingModel: String(req.body?.safeguardingModel || 'LOCAL_PSP_POOL').toUpperCase() as any,
        railType: String(req.body?.railType || 'LOCAL_INSTANT').toUpperCase() as any,
        partnerBankName: String(req.body?.partnerBankName || ''),
        accountIdentifier: String(req.body?.accountIdentifier || ''),
        routingOrIban:
          typeof req.body?.routingOrIban === 'string' ? req.body.routingOrIban : undefined,
      });
      return res.status(201).json({ account });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to register settlement account.' });
    }
  });

  router.patch('/settlement-accounts/:id/status', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to update settlement account status.' });
    }
    try {
      const status = String(req.body?.status || '').toUpperCase() as any;
      const account = settlementAccountsService.updateSettlementAccountStatus(
        String(req.params.id),
        status
      );
      return res.json({ account });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to update settlement account status.' });
    }
  });

  router.post('/settlement-accounts/:id/balance', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to record bank balance snapshots.' });
    }
    try {
      const account = settlementAccountsService.recordBankBalanceSnapshot({
        accountId: String(req.params.id),
        reportedBankBalanceMinor: BigInt(String(req.body?.reportedBankBalanceMinor ?? '-1')),
        statementReference: String(req.body?.statementReference || ''),
      });
      return res.json({ account });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to record bank balance snapshot.' });
    }
  });

  router.post('/settlement-accounts/:id/sync-balance', async (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to sync partner bank balances.' });
    }
    try {
      const account = await settlementAccountsService.syncPoolBalanceFromPartner(
        String(req.params.id)
      );
      return res.json({ account });
    } catch (err: any) {
      const msg = String(err?.message || 'Unable to sync partner bank balance.');
      const status = msg.includes('BLOCKED_BY_PROVIDER') ? 503 : 400;
      return res.status(status).json({ error: msg });
    }
  });

  router.post('/settlement-accounts/routes', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to configure country settlement routes.' });
    }
    try {
      const route = settlementAccountsService.upsertCountrySettlementRoute({
        countryCode: String(req.body?.countryCode || ''),
        currency: String(req.body?.currency || ''),
        settlementAccountId: String(req.body?.settlementAccountId || ''),
        railName: String(req.body?.railName || ''),
        settlementSchedule: req.body?.settlementSchedule
          ? (String(req.body.settlementSchedule).toUpperCase() as any)
          : undefined,
        active: req.body?.active !== false,
      });
      return res.status(201).json({ route });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to configure settlement route.' });
    }
  });

  router.get('/settlement-accounts/routes/resolve', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required to resolve settlement routes.' });
    }
    try {
      const resolved = settlementAccountsService.resolveSettlementRoute({
        countryCode: String(req.query?.countryCode || ''),
        currency: String(req.query?.currency || ''),
      });
      return res.json(resolved);
    } catch (err: any) {
      return res.status(422).json({ error: err?.message || 'No settlement route configured.' });
    }
  });

  router.get('/settlement-accounts/parity', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.adminRole === 'NONE') {
      return res.status(403).json({ error: 'Admin privileges required for safeguarding parity.' });
    }
    return res.json(settlementAccountsService.evaluateSafeguardingParity(loomaPayPlatform));
  });

  // ============================================================================
  // BUSINESS FINANCIAL REPORTING & STATEMENTS ENGINE (Immutable Ledger-Backed)
  // ============================================================================
  const authorizeBusinessStatementAccess = (user: PayUser, businessId: string, res: Response) => {
    const snap = loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: false });
    const biz = snap.businesses.find((b) => b.id === businessId);
    if (!biz) {
      res.status(404).json({ error: `Business '${businessId}' not found.` });
      return null;
    }
    const isAdmin = user.adminRole !== 'NONE';
    const isOwner = biz.ownerUserId === user.id;
    const isActiveMember = (biz.members || []).some(
      (m) => m.userId === user.id && m.status === 'ACTIVE'
    );
    if (!isAdmin && !isOwner && !isActiveMember) {
      res.status(403).json({ error: 'Forbidden: you do not have access to this business statement.' });
      return null;
    }
    return biz;
  };

  const generateStatementFromRequest = (req: Request, businessId: string) => {
    const rawReportType = req.query.reportType ? String(req.query.reportType).trim().toUpperCase() : 'MONTHLY';
    if (!STATEMENT_REPORT_TYPES.includes(rawReportType as StatementReportType)) {
      throw new Error(`Invalid reportType '${rawReportType}'.`);
    }
    const rawCategory = req.query.category ? String(req.query.category).trim().toUpperCase() : 'ALL';
    if (
      rawCategory !== 'ALL' &&
      !STATEMENT_TRANSACTION_CATEGORIES.includes(rawCategory as StatementTransactionCategory)
    ) {
      throw new Error(`Invalid category filter '${rawCategory}'.`);
    }

    return buildBusinessStatement({
      platform: loomaPayPlatform,
      businessId,
      reportType: rawReportType as StatementReportType,
      month: typeof req.query.month === 'string' ? req.query.month : undefined,
      date: typeof req.query.date === 'string' ? req.query.date : undefined,
      startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
      endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
      currency: typeof req.query.currency === 'string' ? req.query.currency : 'ALL',
      category: rawCategory as StatementTransactionCategory | 'ALL',
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      disputesService: riskComplianceDisputesService,
      fxService: fxEngineService,
      taxService: loomaTaxService,
    });
  };

  router.get('/businesses/:id/statements', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const businessId = String(req.params.id || '').trim();
    if (!authorizeBusinessStatementAccess(user, businessId, res)) return;
    try {
      const statement = generateStatementFromRequest(req, businessId);
      return res.json({ statement });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to generate business statement.' });
    }
  });

  router.get('/businesses/:id/statements/export.csv', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const businessId = String(req.params.id || '').trim();
    if (!authorizeBusinessStatementAccess(user, businessId, res)) return;
    try {
      const statement = generateStatementFromRequest(req, businessId);
      const csv = renderBusinessStatementCsv(statement);
      const safeId = statement.header.statementId.replace(/[^A-Za-z0-9_-]/g, '');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="looma-statement-${safeId}.csv"`);
      return res.send(csv);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to export CSV statement.' });
    }
  });

  router.get('/businesses/:id/statements/export.pdf', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const businessId = String(req.params.id || '').trim();
    if (!authorizeBusinessStatementAccess(user, businessId, res)) return;
    try {
      const statement = generateStatementFromRequest(req, businessId);
      const pdf = renderBusinessStatementPdfBuffer(statement);
      const safeId = statement.header.statementId.replace(/[^A-Za-z0-9_-]/g, '');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="looma-statement-${safeId}.pdf"`);
      return res.send(pdf);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to export PDF statement.' });
    }
  });

  router.get('/businesses/:id/statements/export.xlsx', (req, res) => {
    const user = requireUser(req, res);
    if (!user) return;
    const businessId = String(req.params.id || '').trim();
    if (!authorizeBusinessStatementAccess(user, businessId, res)) return;
    try {
      const statement = generateStatementFromRequest(req, businessId);
      const xlsx = renderBusinessStatementXlsxBuffer(statement);
      const safeId = statement.header.statementId.replace(/[^A-Za-z0-9_-]/g, '');
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="looma-statement-${safeId}.xlsx"`);
      return res.send(xlsx);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to export XLSX statement.' });
    }
  });

  return router;
}
