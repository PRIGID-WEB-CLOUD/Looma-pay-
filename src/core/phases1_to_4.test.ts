// Comprehensive Automated Tests — Phases 1, 2, 3 & 4
// Covers Financial Engine Hardening, Production PG Fail-Closed, Versioned Encryption & Rotation,
// Async Pending Confirmation, Separate Currency Capabilities, BigInt FX Engine, Beneficiaries,
// Authorize/Capture/Void, Partial Refunds, Enhanced Payment Links, Connect 5-Field Truth Model & Invoicing.

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import {
  encryptSecret,
  decryptSecret,
  rotateEncryptedSecret,
  resolveSessionSigningSecret,
  redactSensitiveData,
} from './crypto';
import { assertProductionDatabaseRequirement } from '../db/persistence';
import { LoomaPayPlatformService } from './platform';
import {
  WALLET_SUPPORTED_CURRENCIES,
  TRANSFER_SUPPORTED_CURRENCIES,
  getCurrencyCapabilities,
  assertWalletCurrencySupported,
  parseExtendedDisplayAmountToMinor,
  formatExtendedMoney,
} from './currencies';
import { FxEngineService, parseRateStringToScaled } from './fx';
import { BeneficiaryService } from './beneficiaries';
import { EnhancedPaymentLinksService } from './paymentLinks';
import { InvoicingService, renderInvoicePdfBuffer } from './invoicing';
import {
  classifyProviderTruthStatus,
  ProviderHealthMonitor,
  executeProviderCallWithPolicy,
} from '../connect/providerStatusModel';

// ============================================================================
// PHASE 1 — FINANCIAL ENGINE HARDENING
// ============================================================================
test('Phase 1: Production refuses to start without PostgreSQL (no silent memory fallback)', () => {
  assert.throws(
    () => assertProductionDatabaseRequirement({ APP_ENV: 'production' }),
    /PostgreSQL.*mandatory in production/i
  );
  // Sandbox/dev continues cleanly
  assert.doesNotThrow(() => assertProductionDatabaseRequirement({ APP_ENV: 'sandbox' }));
});

test('Phase 1: Versioned AES-256-GCM encryption, key rotation, fail-closed prod secret & redaction', () => {
  const envV1 = {
    APP_ENV: 'production',
    LOOMA_ENCRYPTION_MASTER_KEY: 'a'.repeat(64),
    LOOMA_ENCRYPTION_KEY_VERSION: 'v1',
  };
  const ct = encryptSecret('whsec_live_secret_987654', { env: envV1, aad: 'webhook:ep_1' });
  assert.ok(ct.startsWith('enc:v1:'));
  const dec1 = decryptSecret(ct, { env: envV1, aad: 'webhook:ep_1' });
  assert.equal(dec1.plaintext, 'whsec_live_secret_987654');
  assert.equal(dec1.needsRotation, false);

  // Rotate to v2 while retaining v1 in previous keys
  const envV2 = {
    APP_ENV: 'production',
    LOOMA_ENCRYPTION_MASTER_KEY: 'b'.repeat(64),
    LOOMA_ENCRYPTION_KEY_VERSION: 'v2',
    LOOMA_ENCRYPTION_PREVIOUS_KEYS: JSON.stringify({ v1: 'a'.repeat(64) }),
  };
  const rotated = rotateEncryptedSecret(ct, { env: envV2, aad: 'webhook:ep_1' });
  assert.equal(rotated.rotated, true);
  assert.equal(rotated.fromVersion, 'v1');
  assert.equal(rotated.toVersion, 'v2');
  assert.ok(rotated.ciphertext.startsWith('enc:v2:'));
  assert.equal(decryptSecret(rotated.ciphertext, { env: envV2, aad: 'webhook:ep_1' }).plaintext, 'whsec_live_secret_987654');

  // Fail closed in production when signing/encryption keys are absent
  assert.throws(() => resolveSessionSigningSecret({ APP_ENV: 'production' }), /SESSION_SIGNING_SECRET/);
  assert.throws(() => encryptSecret('test', { env: { APP_ENV: 'production' } }), /LOOMA_ENCRYPTION_MASTER_KEY/);

  // Redaction strips sensitive keys
  const redacted = redactSensitiveData({ apiKey: 'sk_live_abc', nested: { webhookSecret: 'whsec_123' }, ok: 'visible' });
  assert.equal(redacted.apiKey, '[REDACTED]');
  assert.equal(redacted.nested.webhookSecret, '[REDACTED]');
  assert.equal(redacted.ok, 'visible');
});

test('Phase 1: Exported state encrypts webhookSecrets and async pending payments NEVER credit wallets', () => {
  const svc = new LoomaPayPlatformService({ seedDemoData: true });
  const snap = svc.getFullPlatformSnapshot({ scopeForUser: false });
  const biz = snap.businesses[0];
  const merchantAcc = snap.accounts.find((a) => a.ownerId === biz.id && a.currency === 'GHS')!;

  // Webhook secrets exported encrypted, never plaintext
  const exported = svc.exportState();
  for (const [, secretVal] of exported.webhookSecrets) {
    assert.ok(secretVal.startsWith('enc:'), `Expected encrypted webhook secret, got ${secretVal.slice(0, 12)}`);
  }

  // Create payment intent & mark pending external provider confirmation
  const balBefore = svc.ledger.getAccountBalance(merchantAcc.ledgerAccountId).postedBalanceMinor;
  const intent = svc.createDeveloperCheckoutForm({
    businessId: biz.id,
    currency: 'GHS',
    amountMinor: 50000n,
    description: 'Async MoMo Order',
  });
  const pending = svc.markPaymentIntentPendingProvider({
    paymentIntentId: intent.id,
    providerId: 'gh-mtn-momo',
    providerTransactionId: 'mtn_ref_001',
    providerRawStatus: 'PENDING',
  });
  assert.equal(pending.status, 'PROCESSING');
  assert.equal(svc.ledger.getAccountBalance(merchantAcc.ledgerAccountId).postedBalanceMinor, balBefore);

  // Provider webhook deduplication & replay window enforcement
  const first = svc.recordInboundProviderWebhookEvent({
    providerId: 'gh-mtn-momo',
    eventId: 'evt_mtn_123',
    referenceId: intent.id,
    status: 'succeeded',
    eventTimestampMs: Date.now(),
  });
  assert.equal(first.duplicate, false);
  const dup = svc.recordInboundProviderWebhookEvent({
    providerId: 'gh-mtn-momo',
    eventId: 'evt_mtn_123',
    referenceId: intent.id,
    status: 'succeeded',
    eventTimestampMs: Date.now(),
  });
  assert.equal(dup.duplicate, true);
  assert.throws(
    () =>
      svc.recordInboundProviderWebhookEvent({
        providerId: 'gh-mtn-momo',
        eventId: 'evt_mtn_stale',
        status: 'succeeded',
        eventTimestampMs: Date.now() - 10 * 60 * 1000,
      }),
    /replay window/i
  );
});

// ============================================================================
// PHASE 2 — MULTI-CURRENCY CAPABILITIES, FX ENGINE & BENEFICIARIES
// ============================================================================
test('Phase 2: Separate currency registries preserve 6 wallet currencies & exact 0/2/3-decimal BigInt math', () => {
  assert.deepEqual([...WALLET_SUPPORTED_CURRENCIES], ['GHS', 'USD', 'EUR', 'GBP', 'NGN', 'KES']);
  assert.ok(TRANSFER_SUPPORTED_CURRENCIES.includes('XOF'));
  assert.ok(TRANSFER_SUPPORTED_CURRENCIES.includes('TND'));
  assert.throws(() => assertWalletCurrencySupported('XOF'), /not enabled for wallet holding/i);
  assert.throws(() => parseExtendedDisplayAmountToMinor('10.50', 'XOF'), /0 decimal places/i);

  assert.equal(parseExtendedDisplayAmountToMinor('25000', 'XOF'), 25000n);
  assert.equal(formatExtendedMoney(25000n, 'XOF'), 'CFA25,000');
  assert.equal(parseExtendedDisplayAmountToMinor('12.345', 'TND'), 12345n);
  assert.equal(formatExtendedMoney(12345n, 'TND'), 'DT12.345');

  const caps = getCurrencyCapabilities();
  assert.equal(caps.WALLET_SUPPORTED_CURRENCIES.length, 6);
  assert.ok(caps.FX_SUPPORTED_CURRENCY_PAIRS.includes('USD/GHS'));
});

test('Phase 2: FX Engine blocks without rate provider, quotes/locks/executes/reverses with balanced BigInt ledger', async () => {
  const svc = new LoomaPayPlatformService({ seedDemoData: true });
  const fx = new FxEngineService();

  // Honest fail-closed without configured rate provider
  assert.equal(fx.getRateProviderStatus().status, 'BLOCKED_BY_PROVIDER');
  await assert.rejects(
    () =>
      fx.createQuote({
        ownerId: 'u_1',
        sourceCurrency: 'USD',
        destinationCurrency: 'GHS',
        sourceAmountMinor: 10000n,
      }),
    /BLOCKED_BY_PROVIDER/
  );

  // Register deterministic test FX provider (1 USD = 15.00 GHS)
  fx.setRateProvider({
    providerName: 'TestInstitutionalFeed',
    async getRate(src, dst) {
      assert.equal(src, 'USD');
      assert.equal(dst, 'GHS');
      return {
        providerName: 'TestInstitutionalFeed',
        sourceCurrency: src,
        destinationCurrency: dst,
        midMarketRateScaled: parseRateStringToScaled('15.0000'),
        rateTimestamp: new Date().toISOString(),
      };
    },
  });

  const snap = svc.getFullPlatformSnapshot({ scopeForUser: false });
  const usdWallet = snap.accounts.find((a) => a.currency === 'USD')!;
  const ghsWallet = snap.accounts.find((a) => a.currency === 'GHS')!;

  // Ensure USD wallet has sufficient funds via balanced clearing deposit
  const usdClearing = svc.ledger.listAccounts().find((a) => a.isSystemAccount && a.currency === 'USD' && a.code.includes('CLEARING'))!;
  svc.ledger.postJournalEntry({
    transactionId: `fund_usd_${crypto.randomUUID()}`,
    currency: 'USD',
    description: 'Fund USD wallet for FX test',
    lines: [
      { ledgerAccountId: usdClearing.id, direction: 'DEBIT', amountMinor: 50000n, currency: 'USD', lineMemo: 'Fund' },
      { ledgerAccountId: usdWallet.ledgerAccountId, direction: 'CREDIT', amountMinor: 50000n, currency: 'USD', lineMemo: 'Fund' },
    ],
  });

  const usdBefore = svc.ledger.getAccountBalance(usdWallet.ledgerAccountId).postedBalanceMinor;
  const ghsBefore = svc.ledger.getAccountBalance(ghsWallet.ledgerAccountId).postedBalanceMinor;

  const quote = await fx.createQuote({
    ownerId: usdWallet.ownerId,
    sourceCurrency: 'USD',
    destinationCurrency: 'GHS',
    sourceAmountMinor: 10000n, // $100.00
    spreadBps: 100, // 1.00% spread -> customer rate 14.85
    feeBps: 50, // 0.50% fee -> $0.50 fee -> $99.50 converted * 14.85 = 1477.575 -> 147757 pesewas
  });
  assert.equal(quote.feeSourceMinor, '50');
  assert.equal(quote.destinationAmountMinor, '147757');

  const locked = fx.lockQuote(quote.id, usdWallet.ownerId);
  assert.equal(locked.status, 'LOCKED');

  const conv = fx.executeConversion({
    platform: svc,
    quoteId: locked.id,
    sourceAccountId: usdWallet.id,
    destinationAccountId: ghsWallet.id,
    ownerId: usdWallet.ownerId,
  });
  assert.equal(conv.status, 'COMPLETED');
  assert.equal(svc.ledger.getAccountBalance(usdWallet.ledgerAccountId).postedBalanceMinor, usdBefore - 10000n);
  assert.equal(svc.ledger.getAccountBalance(ghsWallet.ledgerAccountId).postedBalanceMinor, ghsBefore + 147757n);
  assert.equal(svc.ledger.verifyLedgerIntegrity().valid, true);

  // Reverse conversion restores exact balances
  const reversed = fx.reverseConversion({ platform: svc, conversionId: conv.id, reason: 'FX test reversal' });
  assert.equal(reversed.status, 'REVERSED');
  assert.equal(svc.ledger.getAccountBalance(usdWallet.ledgerAccountId).postedBalanceMinor, usdBefore);
  assert.equal(svc.ledger.getAccountBalance(ghsWallet.ledgerAccountId).postedBalanceMinor, ghsBefore);
  assert.equal(svc.ledger.verifyLedgerIntegrity().valid, true);

  // Beneficiaries
  const bens = new BeneficiaryService();
  const b = bens.create({
    ownerType: 'BUSINESS',
    ownerId: usdWallet.ownerId,
    name: 'Abidjan Supplier',
    rail: 'MOBILE_MONEY',
    currency: 'XOF',
    countryCode: 'CI',
    destinationIdentifier: '+2250700001122',
  });
  assert.equal(bens.verify(b.id).verified, true);
});

// ============================================================================
// PHASE 3 & 4 — AUTHORIZE/CAPTURE/PARTIAL REFUND, PAYMENT LINKS, CONNECT TRUTH & INVOICING
// ============================================================================
test('Phase 3: Authorize/Capture/Partial Refund, Single-Use Payment Link & Connect 5-Field Truth Model', async () => {
  const svc = new LoomaPayPlatformService({ seedDemoData: true });
  const snap = svc.getFullPlatformSnapshot({ scopeForUser: false });
  const biz = snap.businesses[0];
  const ghsAcc = snap.accounts.find((a) => a.ownerId === biz.id && a.currency === 'GHS')!;

  // Authorize -> Partial Capture -> Partial Refund -> Final Refund -> REVERSED
  const pi = svc.createDeveloperCheckoutForm({
    businessId: biz.id,
    currency: 'GHS',
    amountMinor: 20000n,
    description: 'Hotel Auth',
  });
  const authd = svc.authorizePaymentIntent({
    paymentIntentId: pi.id,
    paymentMethod: 'CARD_3DS',
    payerIdentifier: '4242424242424242',
  });
  assert.equal(authd.status, 'AUTHORIZED');

  const captured = svc.captureAuthorizedPaymentIntent({
    paymentIntentId: pi.id,
    captureAmountMinor: 15000n,
  });
  assert.equal(captured.intent.status, 'SUCCEEDED');
  assert.equal(captured.intent.capturedMinor, '15000');

  const partRef = svc.issuePartialOrFullRefund({
    paymentIntentId: pi.id,
    refundAmountMinor: 5000n,
    reason: 'Partial adjustment',
  });
  assert.equal(partRef.intent.status, 'SUCCEEDED');
  assert.equal(partRef.remainingRefundableMinor, '10000');

  assert.throws(
    () => svc.issuePartialOrFullRefund({ paymentIntentId: pi.id, refundAmountMinor: 10001n, reason: 'Over' }),
    /exceeds remaining refundable/i
  );

  const finalRef = svc.issuePartialOrFullRefund({
    paymentIntentId: pi.id,
    refundAmountMinor: 10000n,
    reason: 'Remaining refund',
  });
  assert.equal(finalRef.intent.status, 'REVERSED');
  assert.equal(svc.ledger.verifyLedgerIntegrity().valid, true);

  // Enhanced Single-Use Customer-Defined Payment Link
  const links = new EnhancedPaymentLinksService();
  const link = links.createLink({
    businessId: biz.id,
    destinationAccountId: ghsAcc.id,
    title: 'Single-Use Retainer',
    linkType: 'CUSTOMER_DEFINED',
    currency: 'GHS',
    minAmountMinor: 5000n,
    maxAmountMinor: 50000n,
    singleUse: true,
    allowedPaymentMethods: ['MTN_MOMO_GH'],
  });
  assert.throws(
    () =>
      links.completeLinkPayment({
        platform: svc,
        slug: link.slug,
        paymentMethod: 'CARD_3DS',
        payerIdentifier: '4242',
        customerAmountMinor: 10000n,
      }),
    /not enabled on this link/i
  );
  const paid = links.completeLinkPayment({
    platform: svc,
    slug: link.slug,
    paymentMethod: 'MTN_MOMO_GH',
    payerIdentifier: '+233240001122',
    customerAmountMinor: 12000n,
  });
  assert.equal(paid.link.collectionsCount, 1);
  assert.equal(paid.link.active, false);
  // Second attempt on single-use link fails cleanly
  assert.throws(
    () =>
      links.completeLinkPayment({
        platform: svc,
        slug: link.slug,
        paymentMethod: 'MTN_MOMO_GH',
        payerIdentifier: '+233240001122',
        customerAmountMinor: 12000n,
      }),
    /inactive|already been used/i
  );

  // Connect 5-field honesty model: generic fallback NEVER misclassified as native
  const fallbackTruth = classifyProviderTruthStatus({
    providerId: 'ao-bank-bai',
    protocol: 'standard-bank-eft',
    configuredInRuntime: false,
  });
  assert.equal(fallbackTruth.adapter_status, 'GENERIC_FALLBACK');
  assert.equal(fallbackTruth.sandbox_status, 'BLOCKED_BY_PROVIDER');
  assert.equal(fallbackTruth.execution_enabled, false);

  const nativeTruth = classifyProviderTruthStatus({
    providerId: 'gh-mtn-momo',
    protocol: 'mtn-momo-openapi',
    configuredInRuntime: true,
  });
  assert.equal(nativeTruth.adapter_status, 'NATIVE_ADAPTER');
  assert.equal(nativeTruth.execution_enabled, true);
  assert.equal(nativeTruth.sandbox_status, 'BLOCKED_BY_PROVIDER'); // Never fabricated!

  // Provider circuit-breaker monitor
  const mon = new ProviderHealthMonitor({ failureThreshold: 2, cooldownMs: 60_000 });
  await assert.rejects(() =>
    executeProviderCallWithPolicy({
      providerId: 'gh-mtn-momo',
      maxRetries: 0,
      monitor: mon,
      operation: async () => {
        throw new Error('Upstream 503');
      },
    })
  );
  await assert.rejects(() =>
    executeProviderCallWithPolicy({
      providerId: 'gh-mtn-momo',
      maxRetries: 0,
      monitor: mon,
      operation: async () => {
        throw new Error('Upstream 503');
      },
    })
  );
  assert.equal(mon.isCircuitOpen('gh-mtn-momo'), true);
});

test('Phase 4: Full Invoicing lifecycle, partial payments, credit notes, overdue sweep & PDF 1.4', async () => {
  const svc = new LoomaPayPlatformService({ seedDemoData: true });
  const snap = svc.getFullPlatformSnapshot({ scopeForUser: false });
  const biz = snap.businesses[0];
  const invSvc = new InvoicingService();

  const draft = invSvc.createInvoice({
    businessId: biz.id,
    customerName: 'Accra Freight Co',
    customerEmail: 'ap@accrafreight.gh',
    currency: 'GHS',
    items: [
      { description: 'Container Clearance', quantity: 2, unitAmountMinor: 10000n, taxRateBps: 1500 },
    ],
    dueDate: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
  });
  assert.equal(draft.status, 'DRAFT');
  assert.equal(draft.subtotalMinor, '20000');
  assert.equal(draft.taxMinor, '3000');
  assert.equal(draft.totalMinor, '23000');

  const sent = await invSvc.finalizeAndSend(draft.id, 'https://pay.loomapay.com');
  assert.equal(sent.invoice.status, 'OPEN');

  // Partial payment (100.00 GHS)
  const p1 = invSvc.payInvoice({
    platform: svc,
    invoiceIdOrToken: draft.publicToken,
    amountMinor: 10000n,
    paymentMethod: 'MTN_MOMO_GH',
    payerIdentifier: '+233240001122',
  });
  assert.equal(p1.invoice.status, 'PARTIALLY_PAID');
  assert.equal(p1.invoice.amountDueMinor, '13000');

  // Credit note (30.00 GHS)
  const cn = invSvc.issueCreditNote({
    invoiceId: draft.id,
    amountMinor: 3000n,
    reason: 'Tax waiver',
  });
  assert.equal(cn.invoice.amountDueMinor, '10000');

  // Final payment settles invoice to PAID
  const p2 = invSvc.payInvoice({
    platform: svc,
    invoiceIdOrToken: draft.id,
    paymentMethod: 'CARD_3DS',
    payerIdentifier: '4242',
  });
  assert.equal(p2.invoice.status, 'PAID');
  assert.equal(p2.invoice.amountDueMinor, '0');

  // Valid PDF 1.4 output
  const pdf = renderInvoicePdfBuffer(p2.invoice, biz.displayName);
  assert.ok(pdf.toString('utf8').startsWith('%PDF-1.4'));
  assert.ok(pdf.toString('utf8').includes(draft.invoiceNumber));
  assert.equal(svc.ledger.verifyLedgerIntegrity().valid, true);
});
