// LOOMA PAY — Automated Unit, Accounting, Integration & Security Test Suite (Section 22)
// Executed via: npx --yes tsx --test src/core/ledger.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMoney,
  parseDisplayAmountToMinor,
  formatMoney,
  addMoney,
  subtractMoney,
  calculateFeeMinor,
} from './money';
import { DoubleEntryLedgerEngine } from './ledger';
import {
  canTransitionTransactionStatus,
  assertMarketEnabled,
  hasBusinessPermission,
  hasAdminPermission,
  formatAdminRoleLabel,
  signWebhookPayload,
  verifyWebhookSignature,
} from './compliance';

test('UNIT: Money calculations strictly use integer BigInt minor units and reject floats', () => {
  assert.throws(() => createMoney(12.34, 'GHS'), /Floating-point numbers are strictly prohibited/);

  const parsed = parseDisplayAmountToMinor('1,250.75', 'GHS');
  assert.equal(parsed.amountMinor, 125075n);
  assert.equal(parsed.currency, 'GHS');
  assert.equal(formatMoney(parsed), 'GH₵1,250.75');

  const sum = addMoney(createMoney(50000n, 'GHS'), createMoney(25050n, 'GHS'));
  assert.equal(sum.amountMinor, 75050n);

  const diff = subtractMoney(sum, createMoney(10025n, 'GHS'));
  assert.equal(diff.amountMinor, 65025n);
});

test('UNIT: Currency separation rejects cross-currency arithmetic without explicit FX quote', () => {
  const ghs = createMoney(10000n, 'GHS');
  const usd = createMoney(10000n, 'USD');
  assert.throws(() => addMoney(ghs, usd), /Currency mismatch error/);
});

test('UNIT: Fee engine calculates exact integer basis points and caps', () => {
  const payment = createMoney(100000n, 'GHS'); // GH₵ 1,000.00
  const feeResult = calculateFeeMinor(payment, {
    feeType: 'MERCHANT_COLLECTION',
    rateBps: 150, // 1.50%
    fixedMinor: 50n, // GH₵ 0.50
  });
  assert.equal(feeResult.feeMinor, 1550n); // GH₵ 15.50
  assert.equal(feeResult.netMinor, 98450n); // GH₵ 984.50
});

test('UNIT: Transaction state machine enforces valid lifecycle transitions', () => {
  assert.equal(canTransitionTransactionStatus('CREATED', 'PROCESSING'), true);
  assert.equal(canTransitionTransactionStatus('PROCESSING', 'SUCCEEDED'), true);
  assert.equal(canTransitionTransactionStatus('SUCCEEDED', 'REFUNDED'), true);
  assert.equal(canTransitionTransactionStatus('FAILED', 'SUCCEEDED'), false);
  assert.equal(canTransitionTransactionStatus('CANCELLED', 'SUCCEEDED'), false);
});

test('ACCOUNTING: Balanced double-entry journal posting and balance reconstruction', () => {
  const ledger = new DoubleEntryLedgerEngine();

  const clearingAsset = ledger.registerLedgerAccount({
    code: '1100-CLEARING-SIM-GHS',
    name: 'Sandbox Provider Clearing Account (GHS)',
    accountClass: 'ASSET',
    currency: 'GHS',
    isSystemAccount: true,
    allowNegativeBalance: true,
  });

  const customerWallet = ledger.registerLedgerAccount({
    code: '2100-CUST-KWAME-GHS',
    name: 'Customer Liability — Kwame Mensah (GHS)',
    accountClass: 'LIABILITY',
    currency: 'GHS',
  });

  const feeRevenue = ledger.registerLedgerAccount({
    code: '4100-REV-FEES-GHS',
    name: 'Platform Fee Revenue (GHS)',
    accountClass: 'REVENUE',
    currency: 'GHS',
    isSystemAccount: true,
  });

  // Deposit GH₵ 500.00 (50,000 pesewas) into customer wallet
  const entry1 = ledger.postJournalEntry({
    transactionId: 'tx-deposit-001',
    currency: 'GHS',
    description: 'Mobile Money Deposit via Sandbox Simulator',
    lines: [
      {
        ledgerAccountId: clearingAsset.id,
        direction: 'DEBIT',
        amountMinor: 50000n,
        currency: 'GHS',
        lineMemo: 'Provider clearing inflow',
      },
      {
        ledgerAccountId: customerWallet.id,
        direction: 'CREDIT',
        amountMinor: 50000n,
        currency: 'GHS',
        lineMemo: 'Credit customer wallet liability',
      },
    ],
  });

  assert.equal(entry1.totalDebitMinor, 50000n);
  assert.equal(entry1.totalCreditMinor, 50000n);
  assert.equal(ledger.getAccountBalance(customerWallet.id).availableBalanceMinor, 50000n);

  // Customer transfers GH₵ 100.00 with GH₵ 1.00 fee
  const merchantWallet = ledger.registerLedgerAccount({
    code: '2200-MERCH-ACCRA-GHS',
    name: 'Merchant Liability — Accra Roasters (GHS)',
    accountClass: 'LIABILITY',
    currency: 'GHS',
  });

  ledger.postJournalEntry({
    transactionId: 'tx-payment-002',
    currency: 'GHS',
    description: 'Checkout Payment to Accra Roasters',
    lines: [
      {
        ledgerAccountId: customerWallet.id,
        direction: 'DEBIT',
        amountMinor: 10000n,
        currency: 'GHS',
        lineMemo: 'Debit payer account',
      },
      {
        ledgerAccountId: merchantWallet.id,
        direction: 'CREDIT',
        amountMinor: 9900n,
        currency: 'GHS',
        lineMemo: 'Credit merchant net settlement',
      },
      {
        ledgerAccountId: feeRevenue.id,
        direction: 'CREDIT',
        amountMinor: 100n,
        currency: 'GHS',
        lineMemo: 'Platform checkout fee',
      },
    ],
  });

  assert.equal(ledger.getAccountBalance(customerWallet.id).availableBalanceMinor, 40000n);
  assert.equal(ledger.getAccountBalance(merchantWallet.id).availableBalanceMinor, 9900n);
  assert.equal(ledger.getAccountBalance(feeRevenue.id).availableBalanceMinor, 100n);

  const integrity = ledger.verifyLedgerIntegrity();
  assert.equal(integrity.valid, true);
  assert.equal(integrity.totalEntriesChecked, 2);
});

test('ACCOUNTING: Unbalanced journal entry, duplicate posting, and insufficient balance rejection', () => {
  const ledger = new DoubleEntryLedgerEngine();

  const clearing = ledger.registerLedgerAccount({
    code: '1100-CLEAR-GHS',
    name: 'Clearing Asset',
    accountClass: 'ASSET',
    currency: 'GHS',
    allowNegativeBalance: true,
  });
  const walletA = ledger.registerLedgerAccount({
    code: '2100-WALLET-A',
    name: 'Wallet A',
    accountClass: 'LIABILITY',
    currency: 'GHS',
  });
  const walletB = ledger.registerLedgerAccount({
    code: '2100-WALLET-B',
    name: 'Wallet B',
    accountClass: 'LIABILITY',
    currency: 'GHS',
  });

  // 1. Unbalanced entry rejected
  assert.throws(
    () =>
      ledger.postJournalEntry({
        transactionId: 'tx-unbalanced',
        currency: 'GHS',
        description: 'Unbalanced attempt',
        lines: [
          { ledgerAccountId: clearing.id, direction: 'DEBIT', amountMinor: 10000n, currency: 'GHS', lineMemo: 'Dr' },
          { ledgerAccountId: walletA.id, direction: 'CREDIT', amountMinor: 9500n, currency: 'GHS', lineMemo: 'Cr' },
        ],
      }),
    /Unbalanced journal entry rejected/
  );

  // 2. Fund Wallet A with 10,000 pesewas
  ledger.postJournalEntry({
    transactionId: 'tx-fund-a',
    currency: 'GHS',
    description: 'Initial deposit',
    lines: [
      { ledgerAccountId: clearing.id, direction: 'DEBIT', amountMinor: 10000n, currency: 'GHS', lineMemo: 'Dr' },
      { ledgerAccountId: walletA.id, direction: 'CREDIT', amountMinor: 10000n, currency: 'GHS', lineMemo: 'Cr' },
    ],
  });

  // 3. Duplicate transactionId rejected
  assert.throws(
    () =>
      ledger.postJournalEntry({
        transactionId: 'tx-fund-a',
        currency: 'GHS',
        description: 'Replay deposit',
        lines: [
          { ledgerAccountId: clearing.id, direction: 'DEBIT', amountMinor: 10000n, currency: 'GHS', lineMemo: 'Dr' },
          { ledgerAccountId: walletA.id, direction: 'CREDIT', amountMinor: 10000n, currency: 'GHS', lineMemo: 'Cr' },
        ],
      }),
    /Duplicate ledger posting rejected/
  );

  // 4. Insufficient balance rejected when attempting to spend 15,000 pesewas
  assert.throws(
    () =>
      ledger.postJournalEntry({
        transactionId: 'tx-overdraft',
        currency: 'GHS',
        description: 'Attempt overdraft',
        lines: [
          { ledgerAccountId: walletA.id, direction: 'DEBIT', amountMinor: 15000n, currency: 'GHS', lineMemo: 'Dr' },
          { ledgerAccountId: walletB.id, direction: 'CREDIT', amountMinor: 15000n, currency: 'GHS', lineMemo: 'Cr' },
        ],
      }),
    /Insufficient available funds/
  );
});

test('ACCOUNTING: Immutable journal entries and contra-reversal workflow', () => {
  const ledger = new DoubleEntryLedgerEngine();
  const clearing = ledger.registerLedgerAccount({
    code: '1100-CLR',
    name: 'Clearing',
    accountClass: 'ASSET',
    currency: 'GHS',
    allowNegativeBalance: true,
  });
  const customer = ledger.registerLedgerAccount({
    code: '2100-CUST',
    name: 'Customer',
    accountClass: 'LIABILITY',
    currency: 'GHS',
  });

  const entry = ledger.postJournalEntry({
    transactionId: 'tx-orig-100',
    currency: 'GHS',
    description: 'Original credit',
    lines: [
      { ledgerAccountId: clearing.id, direction: 'DEBIT', amountMinor: 25000n, currency: 'GHS', lineMemo: 'Dr' },
      { ledgerAccountId: customer.id, direction: 'CREDIT', amountMinor: 25000n, currency: 'GHS', lineMemo: 'Cr' },
    ],
  });

  assert.equal(Object.isFrozen(entry), true);
  assert.equal(ledger.getAccountBalance(customer.id).availableBalanceMinor, 25000n);

  // Reverse the entry
  const reversal = ledger.reverseJournalEntry({
    originalEntryId: entry.id,
    reversalTransactionId: 'tx-rev-100',
    reason: 'Duplicate customer transfer reversal',
  });

  assert.equal(reversal.isReversal, true);
  assert.equal(reversal.reversesEntryId, entry.id);
  assert.equal(ledger.getAccountBalance(customer.id).availableBalanceMinor, 0n);

  // Second reversal of same entry is rejected
  assert.throws(
    () =>
      ledger.reverseJournalEntry({
        originalEntryId: entry.id,
        reversalTransactionId: 'tx-rev-101',
        reason: 'Double reversal attempt',
      }),
    /already been reversed/
  );
});

test('SECURITY & COMPLIANCE: RBAC forbids direct balance editing and enforces webhook HMAC replay protection', () => {
  // Rule #9: No admin or owner can ever directly edit a posted balance
  assert.equal(hasBusinessPermission('OWNER', 'admin:edit_posted_balance'), false);
  assert.equal(hasAdminPermission('ADMIN_FINANCE', 'admin:edit_posted_balance'), false);
  assert.equal(hasAdminPermission('SUPER_AUDITOR', 'admin:edit_posted_balance'), false);

  // Separation of duties
  assert.equal(hasBusinessPermission('FINANCE_STAFF', 'business:initiate_payout'), true);
  assert.equal(hasBusinessPermission('FINANCE_STAFF', 'business:approve_payout'), false);
  assert.equal(hasBusinessPermission('VIEWER', 'business:issue_refund'), false);

  // Country gate: Ghana active, unsupported markets blocked
  const gh = assertMarketEnabled('GH');
  assert.equal(gh.defaultCurrency, 'GHS');
  assert.throws(() => assertMarketEnabled('NG'), /UNSUPPORTED_DISABLED/);

  // Webhook HMAC & Replay protection
  const secret = 'whsec_test_looma_secret_key_998877';
  const payload = JSON.stringify({ event: 'payment.succeeded', id: 'evt_001', amount_minor: '50000' });
  const now = 1764280000;
  const sig = signWebhookPayload({ payloadJson: payload, secret, timestampSeconds: now });

  const seenEvents = new Set<string>();
  const validVerify = verifyWebhookSignature({
    payloadJson: payload,
    signatureHeader: sig,
    secret,
    nowSeconds: now + 15,
    seenEventIds: seenEvents,
    eventId: 'evt_001',
  });
  assert.equal(validVerify.valid, true);

  // Replay of same eventId rejected
  const replayVerify = verifyWebhookSignature({
    payloadJson: payload,
    signatureHeader: sig,
    secret,
    nowSeconds: now + 20,
    seenEventIds: seenEvents,
    eventId: 'evt_001',
  });
  assert.equal(replayVerify.valid, false);
  assert.match(replayVerify.reason ?? '', /replay prevented/);

  // Expired timestamp rejected
  const expiredVerify = verifyWebhookSignature({
    payloadJson: payload,
    signatureHeader: sig,
    secret,
    nowSeconds: now + 900,
  });
  assert.equal(expiredVerify.valid, false);
});

test('INTEGRATION: Unified Personal + Business Pay enforces Looma Auth role permissions and separates Admin access', async () => {
  const { LoomaPayPlatformService } = await import('./platform');
  const service = new LoomaPayPlatformService({ seedDemoData: true });

  // 1. Default user is Kwame Mensah (OWNER + SUPER_AUDITOR)
  let snap = service.getFullPlatformSnapshot();
  assert.equal(snap.activeBusinessRole, 'OWNER');
  assert.equal(snap.activePermissions.canAccessBusiness, true);
  assert.equal(snap.activePermissions.canApprovePayout, true);
  assert.equal(snap.activePermissions.canAccessAdmin, true);

  // 2. Switch to Esi Mansa (Personal Consumer Only — no business membership, no admin role)
  service.switchActiveUser('usr_esi_personal_05');
  snap = service.getFullPlatformSnapshot();
  assert.equal(snap.activeBusinessRole, 'NONE');
  assert.equal(snap.activePermissions.canAccessBusiness, false);
  assert.equal(snap.activePermissions.canAccessAdmin, false);

  // Esi cannot initiate a business payout
  assert.throws(
    () =>
      service.initiatePayout({
        sourceAccountId: 'acc_business_ghs_01',
        destinationType: 'BANK_ACCOUNT',
        destinationProvider: 'Ecobank Ghana',
        destinationAccountMasked: 'GH44 ECOB **** 8821',
        destinationName: 'Accra Roasters',
        amountMinor: 10000n,
      }),
    /RBAC Policy Denial/
  );

  // 3. Switch to Kofi Boateng (FINANCE_STAFF — can initiate business payout, cannot approve dual-control payout)
  service.switchActiveUser('usr_kofi_staff_03');
  snap = service.getFullPlatformSnapshot();
  assert.equal(snap.activeBusinessRole, 'FINANCE_STAFF');
  assert.equal(snap.activePermissions.canInitiatePayout, true);
  assert.equal(snap.activePermissions.canApprovePayout, false);

  assert.throws(() => service.approveDualControlPayout('po_dual_approval_01'), /RBAC Policy Denial/);

  // 4. Switch to Ama Osei (Business ADMIN + ADMIN_FINANCE — can approve dual-control payout)
  service.switchActiveUser('usr_ama_osei_02');
  const approved = service.approveDualControlPayout('po_dual_approval_01');
  assert.equal(approved.status, 'SUCCEEDED');
  assert.equal(service.ledger.verifyLedgerIntegrity().valid, true);
});

test('INTEGRATION: Full Platform Workflows (Payment Methods, Subscriptions, Payment Links, Dev Webhooks, Admin Risk)', async () => {
  const { LoomaPayPlatformService } = await import('./platform');
  const service = new LoomaPayPlatformService({ seedDemoData: true });

  // 1. Personal Payment Method linking (Rule #11: masked only, no CVV)
  const pm = service.addPaymentMethod({
    methodType: 'TOKENIZED_CARD',
    provider: 'Mastercard 3DS Vault',
    label: 'Travel Debit',
    identifierLast4: '9914',
    currency: 'USD',
  });
  assert.equal(pm.maskedIdentifier, 'Mastercard 3DS Vault •••• 9914');
  assert.equal('cvv' in pm, false);

  // 2. Personal Subscription recurring charge posts double-entry transaction
  const beforePersonal = BigInt(service.getAccount('acc_personal_ghs_01').balance.availableMinor);
  const chargeRes = service.chargeSubscriptionCycle('sub_roasters_club_01');
  const afterPersonal = BigInt(service.getAccount('acc_personal_ghs_01').balance.availableMinor);
  assert.equal(chargeRes.transaction.transactionType, 'SUBSCRIPTION_PAYMENT');
  assert.equal(beforePersonal - afterPersonal, 24000n);

  // 3. Business Payment Link collection credits merchant net of 1.50% fee
  const beforeBiz = BigInt(service.getAccount('acc_business_ghs_01').balance.postedMinor);
  const linkRes = service.collectPaymentLink({
    linkId: 'plink_roasters_box',
    payerName: 'Akosua Mensah',
    paymentMethod: 'MTN_MOMO_GH',
  });
  const afterBiz = BigInt(service.getAccount('acc_business_ghs_01').balance.postedMinor);
  assert.equal(linkRes.link.collectionsCount, 20);
  assert.equal(afterBiz - beforeBiz, 47280n); // 48,000 - 1.50% (720) = 47,280 pesewas

  // 4. Developer API Key revocation & Test Signed Webhook delivery
  const revoked = service.revokeApiKey('key_sandbox_01');
  assert.equal(revoked.status, 'REVOKED');
  const delivery = service.sendTestWebhook('wh_ep_01', 'payment.succeeded');
  assert.match(delivery.hmacSignature, /^t=\d+,v1=[a-f0-9]{64}$/);

  // 5. Admin Risk Alert resolution & Account Compliance state update without touching balance
  const resolved = service.updateRiskAlertStatus('risk_01', 'RESOLVED');
  assert.equal(resolved.status, 'RESOLVED');
  const beforeFreezeBal = service.getAccount('acc_personal_esi_ghs').balance.postedMinor;
  const restricted = service.updateAccountStatus('acc_personal_esi_ghs', 'RESTRICTED');
  assert.equal(restricted.status, 'RESTRICTED');
  assert.equal(restricted.balance.postedMinor, beforeFreezeBal);

  // Global double-entry trial balance must remain strictly balanced across all operations
  assert.equal(service.ledger.verifyLedgerIntegrity().valid, true);
});

test('AUTH & ISOLATION: Shared auth enforces Personal vs Business account-type separation, scrypt passwords, and scoped snapshots', async () => {
  const { LoomaPayPlatformService } = await import('./platform');
  const service = new LoomaPayPlatformService({ seedDemoData: true });

  // 1. Register a brand-new Personal account
  const personalReg = service.registerAccount({
    accountType: 'PERSONAL',
    fullName: 'Maya Lin',
    email: 'maya.lin@example.com',
    password: 'StrongPassword2026!',
    defaultCurrency: 'USD',
  });
  assert.equal(personalReg.user.accountType, 'PERSONAL');
  assert.equal(personalReg.business, undefined);
  assert.ok(personalReg.token.length >= 32);

  // Scoped snapshot for Personal user must NEVER expose business data
  const personalSnap = service.runAsUser(personalReg.user.id, () =>
    service.getFullPlatformSnapshot({ scopeForUser: true })
  );
  assert.equal(personalSnap.user.accountType, 'PERSONAL');
  assert.equal(personalSnap.activePermissions.canAccessBusiness, false);
  assert.equal(personalSnap.businesses.length, 0);
  assert.equal(personalSnap.paymentIntents.length, 1);
  assert.equal(personalSnap.paymentIntents[0].ownerType, 'PERSONAL');
  assert.equal(personalSnap.paymentIntents[0].id, personalSnap.accounts[0].defaultCheckoutId);
  assert.equal(personalSnap.paymentIntents[0].isAccountDefault, true);
  assert.equal(personalSnap.paymentIntents[0].deletable, false);
  assert.equal(personalSnap.payouts.length, 0);
  assert.equal(personalSnap.accounts.length, 1);
  assert.equal(personalSnap.accounts[0].ownerType, 'USER');
  assert.equal(personalSnap.accounts[0].currency, 'USD');

  // 2. Business registration requires a business name
  assert.throws(
    () =>
      service.registerAccount({
        accountType: 'BUSINESS',
        fullName: 'Devon Brooks',
        email: 'devon@northstar.io',
        password: 'StrongPassword2026!',
        defaultCurrency: 'USD',
        businessName: '',
      }),
    /business name/i
  );

  // 3. Register a brand-new Business account
  const bizReg = service.registerAccount({
    accountType: 'BUSINESS',
    fullName: 'Devon Brooks',
    email: 'devon@northstar.io',
    password: 'StrongPassword2026!',
    defaultCurrency: 'USD',
    businessName: 'Northstar Studio LLC',
    industry: 'Software & SaaS',
    annualRevenue: '$100,000–$499,999',
    employeeCount: '6–10',
  });
  assert.equal(bizReg.user.accountType, 'BUSINESS');
  assert.equal(bizReg.business?.displayName, 'Northstar Studio LLC');

  // Scoped snapshot for Business user has their business & merchant account, zero personal accounts
  const bizSnap = service.runAsUser(bizReg.user.id, () =>
    service.getFullPlatformSnapshot({ scopeForUser: true })
  );
  assert.equal(bizSnap.user.accountType, 'BUSINESS');
  assert.equal(bizSnap.activeBusinessRole, 'OWNER');
  assert.equal(bizSnap.activePermissions.canAccessBusiness, true);
  assert.equal(bizSnap.businesses.length, 1);
  assert.equal(bizSnap.businesses[0].displayName, 'Northstar Studio LLC');
  assert.equal(bizSnap.accounts.every((a) => a.ownerType === 'BUSINESS'), true);

  // 4. Password authentication & session lifecycle
  assert.throws(
    () => service.authenticateWithPassword('maya.lin@example.com', 'WrongPass123!'),
    /Invalid email or password/
  );
  const loginRes = service.authenticateWithPassword('maya.lin@example.com', 'StrongPassword2026!');
  assert.equal(loginRes.user.id, personalReg.user.id);
  assert.equal(service.verifySessionToken(loginRes.token)?.id, personalReg.user.id);
  service.revokeSessionToken(loginRes.token);
  assert.equal(service.verifySessionToken(loginRes.token), null);
});

test('ADMIN ROLE: STAFF role has Looma Admin console permissions and formats cleanly while forbidding direct balance edits', async () => {
  assert.equal(formatAdminRoleLabel('STAFF'), 'Staff');
  assert.equal(formatAdminRoleLabel('NONE'), 'None');
  assert.equal(hasAdminPermission('STAFF', 'admin:view_ledger'), true);
  assert.equal(hasAdminPermission('STAFF', 'admin:reconcile_settlement'), true);
  assert.equal(hasAdminPermission('STAFF', 'admin:review_kyc'), true);
  assert.equal(hasAdminPermission('STAFF', 'admin:manage_risk_cases'), true);
  assert.equal(hasAdminPermission('STAFF', 'admin:edit_posted_balance'), false);

  const { LoomaPayPlatformService } = await import('./platform');
  const service = new LoomaPayPlatformService({ seedDemoData: false });
  const reg = service.registerAccount({
    accountType: 'BUSINESS',
    fullName: 'Staff Operator',
    email: 'staff@looma.com',
    password: 'StrongPassword2026!',
    defaultCurrency: 'USD',
    businessName: 'Staff Ops Co',
    industry: 'Software & SaaS',
    annualRevenue: '$100,000–$499,999',
    employeeCount: '11–50',
  });
  assert.equal(reg.user.adminRole, 'NONE');
  reg.user.adminRole = 'STAFF';

  const snap = service.runAsUser(reg.user.id, () =>
    service.getFullPlatformSnapshot({ scopeForUser: true })
  );
  assert.equal(snap.user.adminRole, 'STAFF');
  assert.equal(snap.activePermissions.canAccessAdmin, true);
  assert.equal(snap.activePermissions.canReviewKyc, true);
  assert.equal(snap.activePermissions.canReconcileSettlement, true);
  assert.equal(snap.activePermissions.canManageRiskCases, true);
});



