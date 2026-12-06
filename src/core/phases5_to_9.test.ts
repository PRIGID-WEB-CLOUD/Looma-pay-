// Comprehensive Automated Tests — Phases 5, 6, 7, 8 & 9
// Covers Recurring Billing/Proration/Usage/Dunning/Jobs, Marketplace Splits & Proportional Refunds,
// AML/Velocity Risk Engine, Disputes/Chargebacks Ledger Ring-Fencing, Settlement Batches & Partner Reconciliation,
// Sliding-Window Rate Limiter, Virtual Bank Accounts, Card Issuing JIT Auth, Core Node SDK & Connect Certification.

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import { LoomaPayPlatformService } from './platform';
import {
  RecurringBillingService,
  calculateProrationMinor,
  calculateTieredAmountMinor,
} from './billing';
import { MarketplaceConnectService } from './marketplace';
import { RiskComplianceDisputesService } from './riskAndDisputes';
import { SettlementsTreasuryService } from './settlements';
import { SlidingWindowRateLimiter, ApiTelemetryService } from '../middleware/rateLimit';
import { VirtualAccountsService, signPartnerWebhookPayload } from './virtualAccounts';
import { CardIssuingService } from './issuing';
import {
  generateConnectCertificationReport,
  probeConfiguredProviderSandbox,
} from '../connect/certificationHarness';
import { LoomaPayClient } from '../../packages/sdk-node/index';

// ============================================================================
// PHASE 5 — RECURRING BILLING, PRORATION, USAGE, JOBS & MARKETPLACE SPLITS
// ============================================================================
test('Phase 5A: Recurring billing plans, trials, BigInt proration, tiered/metered usage, dunning & jobs', () => {
  const billing = new RecurringBillingService();
  const baseMs = Date.UTC(2026, 11, 1, 0, 0, 0);

  // Exact tiered pricing
  const tieredPrice = calculateTieredAmountMinor(15, [
    { upTo: 10, unitAmountMinor: '1000' },
    { upTo: null, unitAmountMinor: '800' },
  ]);
  assert.equal(tieredPrice, 14000n); // 10*1000 + 5*800

  // Exact mid-cycle proration (halfway through cycle: 10000 -> 20000 => +5000 net charge)
  const pro = calculateProrationMinor({
    oldPeriodAmountMinor: 10000n,
    newPeriodAmountMinor: 20000n,
    totalPeriodMs: 30 * 86400 * 1000,
    remainingPeriodMs: 15 * 86400 * 1000,
  });
  assert.equal(pro.netProrationMinor, 5000n);

  const starterPlan = billing.createPlan({
    businessId: 'biz_1',
    name: 'Starter Monthly',
    currency: 'GHS',
    unitAmountMinor: 10000n,
    setupFeeMinor: 2000n,
    trialDays: 14,
    interval: 'MONTHLY',
  });
  const proPlan = billing.createPlan({
    businessId: 'biz_1',
    name: 'Pro Monthly',
    currency: 'GHS',
    unitAmountMinor: 30000n,
    interval: 'MONTHLY',
  });

  const created = billing.createSubscription({
    planId: starterPlan.id,
    customerName: 'Kofi Mensah',
    customerEmail: 'kofi@example.com',
    nowMs: baseMs,
  });
  assert.equal(created.subscription.status, 'TRIALING');
  assert.ok(created.initialInvoice); // setup fee invoice
  assert.equal(created.initialInvoice!.totalMinor, '2000');

  // Run renewal job after 14-day trial expires -> moves to ACTIVE & generates cycle invoice
  const afterTrial = billing.runDueJobs({ nowMs: baseMs + 15 * 86400 * 1000 });
  assert.equal(afterTrial.completed, 1);
  assert.equal(afterTrial.generatedInvoices.length, 1);
  assert.equal(created.subscription.status, 'ACTIVE');

  // Upgrade with proration halfway through cycle
  const upgraded = billing.changePlanWithProration({
    subscriptionId: created.subscription.id,
    newPlanId: proPlan.id,
    nowMs: baseMs + 30 * 86400 * 1000,
  });
  assert.ok(BigInt(upgraded.proration.netProrationMinor) > 0n);
  assert.ok(upgraded.prorationInvoice);

  // Idempotent metered usage
  const u1 = billing.recordUsage({ subscriptionId: created.subscription.id, quantity: 42, idempotencyKey: 'u_01' });
  const u2 = billing.recordUsage({ subscriptionId: created.subscription.id, quantity: 42, idempotencyKey: 'u_01' });
  assert.equal(u1.duplicate, false);
  assert.equal(u2.duplicate, true);
  assert.equal(created.subscription.pendingUsageQuantity, 42);

  // Dunning transitions to PAST_DUE and schedules retry job
  const pastDue = billing.recordFailedRenewalAndScheduleDunning(created.subscription.id, baseMs);
  assert.equal(pastDue.status, 'PAST_DUE');
  assert.equal(pastDue.dunningAttemptCount, 1);
});

test('Phase 5B: Marketplace multi-merchant split payments, separate transfers & proportional split refunds', () => {
  const svc = new LoomaPayPlatformService({ seedDemoData: true });
  const mkt = new MarketplaceConnectService();
  const snap = svc.getFullPlatformSnapshot({ scopeForUser: false });
  const biz = snap.businesses[0];
  const platformGhsWallet = snap.accounts.find((a) => a.ownerId === biz.id && a.currency === 'GHS')!;

  const m1 = mkt.createConnectedAccount({
    platform: svc,
    platformBusinessId: biz.id,
    displayName: 'Seller One',
    email: 'one@market.gh',
    countryCode: 'GH',
    defaultCurrency: 'GHS',
    platformFeeBps: 500, // 5%
  });
  const m2 = mkt.createConnectedAccount({
    platform: svc,
    platformBusinessId: biz.id,
    displayName: 'Seller Two',
    email: 'two@market.gh',
    countryCode: 'GH',
    defaultCurrency: 'GHS',
    platformFeeBps: 1000, // 10%
  });
  mkt.setConnectedAccountStatus({ connectedAccountId: m1.id, status: 'ACTIVE', kycStatus: 'VERIFIED' });
  mkt.setConnectedAccountStatus({ connectedAccountId: m2.id, status: 'ACTIVE', kycStatus: 'VERIFIED' });

  const platformBefore = svc.ledger.getAccountBalance(platformGhsWallet.ledgerAccountId).postedBalanceMinor;
  const split = mkt.executeSplitPayment({
    platform: svc,
    platformBusinessId: biz.id,
    platformSettlementLedgerId: platformGhsWallet.ledgerAccountId,
    currency: 'GHS',
    reference: 'ORD-MKT-100',
    allocations: [
      { connectedAccountId: m1.id, grossShareMinor: 10000n }, // fee 500, net 9500
      { connectedAccountId: m2.id, grossShareMinor: 20000n }, // fee 2000, net 18000
    ],
  });

  assert.equal(split.totalGrossMinor, '30000');
  assert.equal(split.totalPlatformFeeMinor, '2500');
  assert.equal(svc.ledger.getAccountBalance(m1.ledgerAccountId).postedBalanceMinor, 9500n);
  assert.equal(svc.ledger.getAccountBalance(m2.ledgerAccountId).postedBalanceMinor, 18000n);
  assert.equal(svc.ledger.getAccountBalance(platformGhsWallet.ledgerAccountId).postedBalanceMinor, platformBefore + 2500n);
  assert.equal(svc.ledger.verifyLedgerIntegrity().valid, true);

  // Full proportional split refund brings all connected & platform commission balances back to exact pre-split state
  const refunded = mkt.refundSplitPayment({
    platform: svc,
    splitPaymentId: split.id,
    platformSettlementLedgerId: platformGhsWallet.ledgerAccountId,
    reason: 'Order cancelled',
  });
  assert.equal(refunded.status, 'REFUNDED');
  assert.equal(svc.ledger.getAccountBalance(m1.ledgerAccountId).postedBalanceMinor, 0n);
  assert.equal(svc.ledger.getAccountBalance(m2.ledgerAccountId).postedBalanceMinor, 0n);
  assert.equal(svc.ledger.getAccountBalance(platformGhsWallet.ledgerAccountId).postedBalanceMinor, platformBefore);
  assert.equal(svc.ledger.verifyLedgerIntegrity().valid, true);
});

// ============================================================================
// PHASE 6 — RISK/AML, DISPUTES, RATE LIMITING & SETTLEMENTS/TREASURY
// ============================================================================
test('Phase 6: AML velocity engine, Disputes ledger hold ring-fencing & Settlement batches/reconciliation', () => {
  const svc = new LoomaPayPlatformService({ seedDemoData: true });
  const risk = new RiskComplianceDisputesService();
  const settlements = new SettlementsTreasuryService();

  // AML high value flag + velocity burst block
  const highVal = risk.evaluateTransactionRisk({
    subjectId: 'subj_1',
    amountMinor: 15000000n,
    currency: 'GHS',
  });
  assert.equal(highVal.decision, 'FLAG');

  let blocked = false;
  for (let i = 0; i < 12; i++) {
    const r = risk.evaluateTransactionRisk({
      subjectId: 'burst_user',
      amountMinor: 1000n,
      currency: 'GHS',
    });
    if (r.decision === 'BLOCK') blocked = true;
  }
  assert.equal(blocked, true);

  // Dispute ring-fences merchant available balance via ledger hold, then settles chargeback on LOST
  const snap = svc.getFullPlatformSnapshot({ scopeForUser: false });
  const biz = snap.businesses[0];
  const pi = svc.createDeveloperCheckoutForm({
    businessId: biz.id,
    currency: 'GHS',
    amountMinor: 40000n,
    description: 'Disputed Order',
  });
  svc.confirmPaymentIntent({
    paymentIntentId: pi.id,
    paymentMethod: 'CARD_3DS',
    payerIdentifier: '4242',
    simulateOutcome: 'SUCCEED',
    useExternalClearing: true,
  });

  const merchantAcc = snap.accounts.find((a) => a.id === pi.merchantAccountId)!;
  const balBeforeDispute = svc.ledger.getAccountBalance(merchantAcc.ledgerAccountId);
  const availBefore = balBeforeDispute.availableBalanceMinor;
  const holdsBefore = balBeforeDispute.pendingHoldsMinor;
  const dispute = risk.openDispute({
    platform: svc,
    paymentIntentId: pi.id,
    reason: 'FRAUDULENT',
    chargebackFeeMinor: 1500n,
  });
  assert.equal(
    svc.ledger.getAccountBalance(merchantAcc.ledgerAccountId).availableBalanceMinor,
    availBefore - 40000n
  );
  assert.equal(
    svc.ledger.getAccountBalance(merchantAcc.ledgerAccountId).pendingHoldsMinor,
    holdsBefore + 40000n
  );

  risk.submitEvidence({ disputeId: dispute.id, submittedBy: 'ops@merchant.gh', receiptReference: 'REC-1' });
  const resolved = risk.resolveDispute({ platform: svc, disputeId: dispute.id, outcome: 'LOST' });
  assert.equal(resolved.status, 'LOST');
  assert.equal(svc.ledger.getAccountBalance(merchantAcc.ledgerAccountId).pendingHoldsMinor, holdsBefore);
  assert.equal(svc.ledger.verifyLedgerIntegrity().valid, true);

  // Settlement batch with 5% rolling reserve + partner report reconciliation + failure auto-reversal
  const batch = settlements.createSettlementBatch({
    platform: svc,
    currency: 'GHS',
    reserveRateBps: 500,
    entries: [{ businessId: biz.id, merchantAccountId: merchantAcc.id, grossMinor: 10000n }],
  });
  assert.equal(batch.totalReserveMinor, '500');
  assert.equal(batch.totalNetPayoutMinor, '9500');

  const recon = settlements.reconcilePartnerReport([
    { reference: batch.items[0].reference, currency: 'GHS', amountMinor: '9500' },
  ]);
  assert.equal(recon.matchedCount, 1);
  assert.equal(recon.discrepancyCount, 0);

  const reversed = settlements.failAndReverseBatch({
    platform: svc,
    batchId: batch.id,
    failureReason: 'Beneficiary bank rejected wire',
  });
  assert.equal(reversed.status, 'FAILED_REVERSED');
  assert.equal(svc.ledger.verifyLedgerIntegrity().valid, true);

  // Sliding-window rate limiter & telemetry
  const limiter = new SlidingWindowRateLimiter();
  assert.equal(limiter.check('k1', { windowMs: 60_000, maxRequests: 2 }).allowed, true);
  assert.equal(limiter.check('k1', { windowMs: 60_000, maxRequests: 2 }).allowed, true);
  assert.equal(limiter.check('k1', { windowMs: 60_000, maxRequests: 2 }).allowed, false);

  const telemetry = new ApiTelemetryService();
  telemetry.record({
    requestId: 'req_1',
    method: 'POST',
    path: '/v1/invoices',
    statusCode: 201,
    durationMs: 12,
    ipAddress: '10.0.0.1',
    authenticated: true,
  });
  assert.equal(telemetry.getUsageMetrics().success2xx, 1);
});

// ============================================================================
// PHASE 7, 8 & 9 — VIRTUAL ACCOUNTS, CARD ISSUING, CORE SDK & CONNECT CERTIFICATION
// ============================================================================
test('Phase 7 & 8: Virtual Accounts, Card Issuing JIT Auth, Core SDK Webhook Verify & Honest Connect Certification', async () => {
  const svc = new LoomaPayPlatformService({ seedDemoData: true });
  const snap = svc.getFullPlatformSnapshot({ scopeForUser: false });
  const usdWallet = snap.accounts.find((a) => a.currency === 'USD')!;

  // 1. Virtual Accounts fail closed without partner, then credit atomically via verified HMAC deposit webhook
  const vaSvc = new VirtualAccountsService();
  assert.equal(vaSvc.getPartnerStatus().status, 'BLOCKED_BY_PROVIDER');
  await assert.rejects(
    () =>
      vaSvc.issueVirtualAccount({
        platform: svc,
        ownerType: 'BUSINESS',
        ownerId: usdWallet.ownerId,
        financialAccountId: usdWallet.id,
        accountHolderName: 'Looma Export Ltd',
        currency: 'USD',
        countryCode: 'US',
      }),
    /BLOCKED_BY_PROVIDER/
  );

  const partnerSecret = 'va_partner_hmac_secret_test';
  vaSvc.setPartnerAdapter({
    partnerCode: 'TEST_BANK_PARTNER',
    webhookSigningSecret: partnerSecret,
    async provisionAccount() {
      return {
        partnerCode: 'TEST_BANK_PARTNER',
        partnerAccountId: 'pva_001',
        accountNumber: '8800123456',
        routingCode: '021000021',
        bankName: 'Partner Clearing Bank',
      };
    },
  });

  const va = await vaSvc.issueVirtualAccount({
    platform: svc,
    ownerType: 'BUSINESS',
    ownerId: usdWallet.ownerId,
    financialAccountId: usdWallet.id,
    accountHolderName: 'Looma Export Ltd',
    currency: 'USD',
    countryCode: 'US',
  });
  const usdBefore = svc.ledger.getAccountBalance(usdWallet.ledgerAccountId).postedBalanceMinor;
  const payload = {
    partnerEventId: 'pevt_dep_001',
    accountNumber: va.accountNumber,
    currency: 'USD' as const,
    amountMinor: '75000',
    senderName: 'Global Buyer Inc',
  };
  const rawBody = JSON.stringify(payload);
  const sig = signPartnerWebhookPayload(rawBody, partnerSecret);

  // Reject bad signature
  assert.throws(
    () => vaSvc.processVerifiedDepositWebhook({ platform: svc, rawBody, signatureHex: '00'.repeat(32), payload }),
    /Invalid virtual account partner webhook signature/i
  );

  // Accept verified signature & deduplicate duplicate delivery
  const dep1 = vaSvc.processVerifiedDepositWebhook({ platform: svc, rawBody, signatureHex: sig, payload });
  const dep2 = vaSvc.processVerifiedDepositWebhook({ platform: svc, rawBody, signatureHex: sig, payload });
  assert.equal(dep1.duplicate, false);
  assert.equal(dep2.duplicate, true);
  assert.equal(svc.ledger.getAccountBalance(usdWallet.ledgerAccountId).postedBalanceMinor, usdBefore + 75000n);

  // 2. Card Issuing: fail closed without BIN sponsor, then enforce MCC/spending limits & JIT ledger holds
  const issuing = new CardIssuingService();
  assert.equal(issuing.getPartnerStatus().status, 'BLOCKED_BY_PROVIDER');
  issuing.setPartnerAdapter({
    partnerCode: 'TEST_BIN_SPONSOR',
    async createPartnerCardholder() {
      return { partnerCardholderId: 'pch_001' };
    },
    async issuePartnerCard() {
      return { partnerCardId: 'pic_001', last4: '4821', expMonth: 12, expYear: 2029 };
    },
  });

  const holder = await issuing.createCardholder({
    ownerType: 'BUSINESS',
    ownerId: usdWallet.ownerId,
    fullName: 'Abena Osei',
    email: 'abena@looma.gh',
    phone: '+233240009999',
    countryCode: 'GH',
    kycVerified: true,
  });
  const card = await issuing.issueCard({
    platform: svc,
    cardholderId: holder.id,
    fundingAccountId: usdWallet.id,
    cardType: 'VIRTUAL',
    currency: 'USD',
    spendingLimitMinor: 30000n,
    blockedMccs: ['7995'], // Block gambling MCC
  });

  // Blocked MCC declined
  const blockedAuth = issuing.handleJitAuthorization({
    platform: svc,
    cardId: card.id,
    partnerAuthId: 'pa_block_1',
    merchantName: 'Casino Online',
    merchantMcc: '7995',
    currency: 'USD',
    amountMinor: 5000n,
  });
  assert.equal(blockedAuth.authorization.decision, 'DECLINED');
  assert.equal(blockedAuth.authorization.declineReason, 'MCC_BLOCKED');

  // Approved auth holds funds, then settles atomically
  const okAuth = issuing.handleJitAuthorization({
    platform: svc,
    cardId: card.id,
    partnerAuthId: 'pa_ok_1',
    merchantName: 'Cloud Hosting',
    merchantMcc: '5734',
    currency: 'USD',
    amountMinor: 20000n,
  });
  assert.equal(okAuth.authorization.decision, 'APPROVED');
  assert.equal(svc.ledger.getAccountBalance(usdWallet.ledgerAccountId).pendingHoldsMinor, 20000n);

  const settledAuth = issuing.settleAuthorization({
    platform: svc,
    authorizationId: okAuth.authorization.id,
  });
  assert.equal(settledAuth.status, 'SETTLED');
  assert.equal(svc.ledger.getAccountBalance(usdWallet.ledgerAccountId).pendingHoldsMinor, 0n);
  assert.equal(svc.ledger.verifyLedgerIntegrity().valid, true);

  // 3. Official Node SDK Webhook Verification
  const whBody = JSON.stringify({ event: 'payment.succeeded', id: 'evt_1' });
  const whTs = Math.floor(Date.now() / 1000);
  const whSecret = 'whsec_test_sdk_secret';
  const whSig = crypto.createHmac('sha256', whSecret).update(`${whTs}.${whBody}`).digest('hex');
  assert.equal(
    LoomaPayClient.verifyWebhookSignature({
      rawBody: whBody,
      signatureHeader: `t=${whTs},v1=${whSig}`,
      secret: whSecret,
    }),
    true
  );

  // 4. Honest Connect Certification Report (zero fabricated sandbox/live verifications)
  const cert = generateConnectCertificationReport({});
  assert.equal(cert.totals.totalProviders, 386);
  assert.equal(cert.totals.sandboxVerified, 0);
  assert.equal(cert.totals.liveVerified, 0);
  assert.ok(cert.totals.nativeAdapters > 0);
  assert.ok(cert.totals.regionalSwitchAdapters > 0);
  assert.ok(cert.totals.genericFallbacks > 0);
  const gcbWave1 = cert.waves.wave1.find((w) => w.providerId === 'gh-bank-gcb-bank');
  assert.equal(gcbWave1?.truth.adapter_status, 'REGIONAL_SWITCH_ADAPTER');
  const probe = await probeConfiguredProviderSandbox({ providerId: 'gh-mtn-momo', env: {} });
  assert.equal(probe.status, 'BLOCKED_BY_PROVIDER');
});
