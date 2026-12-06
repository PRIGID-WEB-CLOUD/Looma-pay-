// LOOMA PAY — Full-Stack CRUD, Ownership, RBAC & Ledger Safety Unit Tests
// Executed via: npx --yes tsx --test src/core/crud.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';
import { LoomaPayPlatformService } from './platform';
import {
  extractAppPayPath,
  extractPaySlug,
  buildAppDomainUrl,
  formatDisplayDomainUrl,
  buildQrMatrix,
} from '../utils/url';
import {
  calculateTransferFeeQuote,
  resolveTransferFeeRule,
  safeParseTransferAmountMinor,
} from './transferFee';
import {
  getProvidersForType,
  findPaymentProvider,
  extractLast4Digits,
  isValidCardExpiry,
  formatMaskedPaymentIdentifier,
} from './paymentProviders';

test('CRUD: Personal & Business financial accounts create, rename, and enforce zero-balance & minimum-account closure rules', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });

  // Switch to Personal user Esi Mansa
  service.switchActiveUser('usr_esi_personal_05');
  const personalBefore = service.getFullPlatformSnapshot({ scopeForUser: true }).accounts;
  assert.ok(personalBefore.length >= 1);

  // Create a new EUR personal account
  const createdEur = service.createNewAccount({
    ownerType: 'USER',
    accountType: 'PERSONAL',
    currency: 'EUR',
    label: 'Travel Fund',
  });
  assert.equal(createdEur.label, 'Travel Fund');
  assert.equal(createdEur.currency, 'EUR');

  // Rename the account
  const renamed = service.updateAccountLabel(createdEur.id, 'Europe Trip 2026');
  assert.equal(renamed.label, 'Europe Trip 2026');

  // Cannot close a funded account
  assert.throws(
    () => service.closeAccount('acc_personal_esi_ghs'),
    /remaining balance/i
  );

  // Close the zero-balance EUR account
  service.closeAccount(createdEur.id);
  const afterClose = service.getFullPlatformSnapshot({ scopeForUser: true }).accounts;
  assert.equal(afterClose.some((a) => a.id === createdEur.id), false);

  // Cannot close the last remaining account even if empty — verify with a newly registered zero-balance user
  const freshUser = service.registerAccount({
    accountType: 'PERSONAL',
    fullName: 'Solo Account User',
    email: 'solo.user@example.com',
    password: 'StrongPassword2026!',
    defaultCurrency: 'USD',
  });
  service.runAsUser(freshUser.user.id, () => {
    const snap = service.getFullPlatformSnapshot({ scopeForUser: true });
    assert.equal(snap.accounts.length, 1);
    assert.throws(
      () => service.closeAccount(snap.accounts[0].id),
      /at least one active account/i
    );
  });

  // Switch to Business Owner Kwame Mensah and verify business account CRUD
  service.switchActiveUser('usr_kwame_mensah_01');
  const bizEur = service.createNewAccount({
    ownerType: 'BUSINESS',
    accountType: 'BUSINESS',
    currency: 'EUR',
    label: 'EU Ops',
  });
  const bizRenamed = service.updateAccountLabel(bizEur.id, 'EU Treasury');
  assert.equal(bizRenamed.label, 'EU Treasury');

  // Finance staff cannot rename or close business accounts
  service.runAsUser('usr_kofi_staff_03', () => {
    assert.throws(
      () => service.updateAccountLabel(bizEur.id, 'Unauthorized Rename'),
      /Owner or Admin/i
    );
    assert.throws(
      () => service.closeAccount(bizEur.id),
      /Owner or Admin/i
    );
  });

  // Owner closes empty business account cleanly
  service.closeAccount(bizEur.id);
  assert.equal(service.ledger.verifyLedgerIntegrity().valid, true);
});

test('CRUD: Personal & Business payment links create, edit, pause/resume (blocks collection when paused), and delete', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });

  // Personal user Esi Mansa
  service.switchActiveUser('usr_esi_personal_05');
  const link = service.createPaymentLink({
    ownerType: 'PERSONAL',
    destinationAccountId: 'acc_personal_esi_ghs',
    title: 'Housewarming Gift',
    description: 'Shared gift contribution',
    currency: 'GHS',
    amountMinor: 12000n,
  });
  assert.equal(link.active, true);
  assert.equal(link.title, 'Housewarming Gift');

  // Edit title, description, amount, and pause
  const updated = service.updatePaymentLink({
    linkId: link.id,
    title: 'Housewarming Fund',
    description: 'Updated split',
    amountMinor: 15000n,
    active: false,
  });
  assert.equal(updated.title, 'Housewarming Fund');
  assert.equal(updated.amountMinor, '15000');
  assert.equal(updated.active, false);

  // Attempting to collect on a paused payment link must fail
  assert.throws(
    () =>
      service.collectPaymentLink({
        linkId: link.id,
        payerName: 'Friend One',
        paymentMethod: 'MTN_MOMO_GH',
      }),
    /paused/i
  );

  // Resume and collect
  service.updatePaymentLink({ linkId: link.id, active: true });
  const collected = service.collectPaymentLink({
    linkId: link.id,
    payerName: 'Friend One',
    paymentMethod: 'MTN_MOMO_GH',
  });
  assert.equal(collected.link.collectionsCount, 1);

  // Another user cannot edit or delete Esi's personal link
  service.runAsUser('usr_kwame_mensah_01', () => {
    assert.throws(
      () => service.updatePaymentLink({ linkId: link.id, title: 'Hijack' }),
      /permission/i
    );
    assert.throws(() => service.deletePaymentLink(link.id), /permission/i);
  });

  // Esi deletes her link
  service.deletePaymentLink(link.id);
  assert.throws(() => service.updatePaymentLink({ linkId: link.id, title: 'Gone' }), /not found/i);
  assert.equal(service.ledger.verifyLedgerIntegrity().valid, true);
});

test('CRUD: Personal payment methods & subscriptions full lifecycle with cross-user ownership checks', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_esi_personal_05');

  // Payment methods: create -> edit -> remove
  const pm = service.addPaymentMethod({
    methodType: 'BANK_ACCOUNT',
    provider: 'GCB Bank',
    label: 'Primary Checking',
    identifierLast4: '4421',
    currency: 'GHS',
  });
  const pmUpdated = service.updatePaymentMethod({
    methodId: pm.id,
    label: 'Salary Checking',
    provider: 'Stanbic Bank',
  });
  assert.equal(pmUpdated.label, 'Salary Checking');
  assert.equal(pmUpdated.provider, 'Stanbic Bank');

  // Cross-user isolation
  service.runAsUser('usr_kwame_mensah_01', () => {
    assert.throws(
      () => service.updatePaymentMethod({ methodId: pm.id, label: 'Stolen' }),
      /not found/i
    );
  });

  service.removePaymentMethod(pm.id);
  assert.throws(() => service.updatePaymentMethod({ methodId: pm.id, label: 'Missing' }), /not found/i);

  // Subscriptions: create -> edit -> pause/resume -> delete
  const sub = service.createSubscription({
    merchantName: 'Looma Music',
    planName: 'Family Plan',
    amountMinor: 4500n,
    interval: 'MONTHLY',
    sourceAccountId: 'acc_personal_esi_ghs',
  });
  assert.equal(sub.merchantName, 'Looma Music');
  assert.equal(sub.amountMinor, '4500');

  const subUpdated = service.updateSubscription({
    subscriptionId: sub.id,
    merchantName: 'Looma Music Plus',
    planName: 'Annual Family',
    amountMinor: 5500n,
    interval: 'ANNUAL',
  });
  assert.equal(subUpdated.merchantName, 'Looma Music Plus');
  assert.equal(subUpdated.amountMinor, '5500');
  assert.equal(subUpdated.interval, 'ANNUAL');

  const paused = service.updateSubscriptionStatus(sub.id, 'PAUSED');
  assert.equal(paused.status, 'PAUSED');

  service.deleteSubscription(sub.id);
  const snap = service.getFullPlatformSnapshot({ scopeForUser: true });
  assert.equal(snap.subscriptions.some((s) => s.id === sub.id), false);

  // Personal preferences support updating fullName
  const prefRes = service.updatePersonalPreferences({
    fullName: 'Esi Mansa-Boateng',
    defaultCurrency: 'GHS',
  });
  assert.equal(prefRes.user.fullName, 'Esi Mansa-Boateng');
});

test('CRUD: Business open checkout edit/cancel & settled checkout immutability + pending payout cancel releases ledger hold', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_kwame_mensah_01');

  // 1. Create open checkout -> edit -> delete
  const intent = service.createPaymentIntent({
    merchantBusinessId: 'biz_accra_roasters_01',
    orderReference: 'ORD-TEST-001',
    currency: 'GHS',
    amountMinor: 25000n,
    description: 'Wholesale Espresso Beans',
    customerName: 'Cafe Accra',
    customerEmail: 'orders@cafeaccra.gh',
  });
  assert.equal(intent.status, 'REQUIRES_ACTION');

  const editedIntent = service.updatePaymentIntent({
    paymentIntentId: intent.id,
    description: 'Wholesale Espresso & Oat Milk',
    customerName: 'Cafe Accra HQ',
    amountMinor: 31000n,
  });
  assert.equal(editedIntent.description, 'Wholesale Espresso & Oat Milk');
  assert.equal(editedIntent.amountMinor, '31000');

  service.deletePaymentIntent(intent.id);
  assert.throws(() => service.deletePaymentIntent(intent.id), /not found/i);

  // 2. Settled checkout cannot be edited or deleted (Rule #9 immutability)
  const intent2 = service.createPaymentIntent({
    merchantBusinessId: 'biz_accra_roasters_01',
    orderReference: 'ORD-TEST-002',
    currency: 'GHS',
    amountMinor: 10000n,
    description: 'Retail Coffee Bag',
  });
  service.confirmPaymentIntent({
    paymentIntentId: intent2.id,
    paymentMethod: 'MTN_MOMO_GH',
    payerIdentifier: '0244112233',
  });
  assert.throws(
    () => service.updatePaymentIntent({ paymentIntentId: intent2.id, description: 'Tamper' }),
    /open checkouts/i
  );
  assert.throws(
    () => service.deletePaymentIntent(intent2.id),
    /cannot be deleted/i
  );

  // 3. Pending payout cancellation releases pending hold and restores available balance
  const beforeAcc = service.getAccount('acc_business_ghs_01');
  const beforeAvail = BigInt(beforeAcc.balance.availableMinor);
  const beforePending = BigInt(beforeAcc.balance.pendingHoldsMinor);

  // Initiate a dual-approval payout (>= 10,000 GHS = 1,000,000 minor units)
  const payout = service.initiatePayout({
    sourceAccountId: 'acc_business_ghs_01',
    destinationType: 'BANK_ACCOUNT',
    destinationProvider: 'Ecobank Ghana',
    destinationAccountMasked: 'GH44 ECOB **** 8821',
    destinationName: 'Accra Roasters Treasury',
    amountMinor: 1200000n,
  });
  assert.equal(payout.status, 'PENDING_APPROVAL');

  const duringAcc = service.getAccount('acc_business_ghs_01');
  assert.equal(BigInt(duringAcc.balance.pendingHoldsMinor) - beforePending, 1200000n);
  assert.equal(beforeAvail - BigInt(duringAcc.balance.availableMinor), 1200000n);

  // Cancel pending payout -> releases pending hold back to available
  service.cancelPendingPayout(payout.id);
  const afterAcc = service.getAccount('acc_business_ghs_01');
  assert.equal(BigInt(afterAcc.balance.pendingHoldsMinor), beforePending);
  assert.equal(BigInt(afterAcc.balance.availableMinor), beforeAvail);

  // Global double-entry ledger remains strictly valid
  assert.equal(service.ledger.verifyLedgerIntegrity().valid, true);
});

test('CRUD: Business team member role updates, removals, self/owner guards & storefront integrations lifecycle', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_kwame_mensah_01');
  const bizId = 'biz_accra_roasters_01';

  // Team: invite -> update role -> remove
  const bizAfterInvite = service.inviteBusinessMember({
    businessId: bizId,
    fullName: 'Jordan Taylor',
    email: 'jordan@accraroasters.gh',
    role: 'FINANCE_STAFF',
  });
  const invited = bizAfterInvite.members.find((m) => m.email === 'jordan@accraroasters.gh');
  assert.ok(invited);

  service.updateBusinessMemberRole({
    businessId: bizId,
    memberId: invited.id,
    role: 'VIEWER',
  });
  const updatedMember = service
    .getFullPlatformSnapshot({ scopeForUser: true })
    .businesses[0].members.find((m) => m.id === invited.id);
  assert.equal(updatedMember?.role, 'VIEWER');

  // Cannot change own role or remove self
  const ownerMember = bizAfterInvite.members.find((m) => m.userId === 'usr_kwame_mensah_01')!;
  assert.throws(
    () => service.updateBusinessMemberRole({ businessId: bizId, memberId: ownerMember.id, role: 'ADMIN' }),
    /own role/i
  );
  assert.throws(
    () => service.removeBusinessMember({ businessId: bizId, memberId: ownerMember.id }),
    /yourself/i
  );

  // Remove invited member
  service.removeBusinessMember({ businessId: bizId, memberId: invited.id });
  const afterRemoval = service
    .getFullPlatformSnapshot({ scopeForUser: true })
    .businesses[0].members.some((m) => m.id === invited.id);
  assert.equal(afterRemoval, false);

  // Storefront integrations: scoped snapshot returns seeded storefronts + create -> edit -> toggle -> delete
  const initialSnap = service.getFullPlatformSnapshot({ scopeForUser: true });
  assert.ok(initialSnap.developerApps.length >= 1);

  const storefront = service.createBusinessIntegration({
    businessId: bizId,
    name: 'Accra Flagship POS',
    description: 'In-store counter terminal',
  });
  assert.equal(storefront.status, 'ACTIVE');

  const editedStorefront = service.updateBusinessIntegration({
    businessId: bizId,
    appId: storefront.id,
    name: 'Accra Osu Flagship POS',
    description: 'Updated retail register',
  });
  assert.equal(editedStorefront.name, 'Accra Osu Flagship POS');

  const toggledOff = service.toggleDeveloperAppStatus(storefront.id);
  assert.equal(toggledOff.status, 'DISABLED');

  const toggledOn = service.toggleDeveloperAppStatus(storefront.id);
  assert.equal(toggledOn.status, 'ACTIVE');

  // Viewer cannot toggle or delete storefront
  service.runAsUser('usr_kofi_staff_03', () => {
    assert.throws(() => service.toggleDeveloperAppStatus(storefront.id), /Owner or Admin/i);
    assert.throws(
      () => service.deleteBusinessIntegration({ businessId: bizId, appId: storefront.id }),
      /Owner or Admin/i
    );
  });

  service.deleteBusinessIntegration({ businessId: bizId, appId: storefront.id });
  const finalSnap = service.getFullPlatformSnapshot({ scopeForUser: true });
  assert.equal(finalSnap.developerApps.some((a) => a.id === storefront.id), false);
});

test('LOOMA CONNECT: Search directory and send transfers directly by Email or Name with strict ownership & currency rules', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_esi_personal_05'); // Esi Mansa

  // 1. Search by email & by name; sender's own account is excluded
  const byEmail = service.searchLoomaConnectRecipients({ query: 'ama.osei@looma.com', currency: 'GHS' });
  assert.equal(byEmail.length, 1);
  assert.equal(byEmail[0].displayName, 'Ama Osei');
  assert.equal(byEmail[0].email, 'ama.osei@looma.com');

  const byName = service.searchLoomaConnectRecipients({ query: 'Kofi Boateng', currency: 'GHS' });
  assert.equal(byName.length, 1);
  assert.equal(byName[0].email, 'kofi.boateng@accraroasters.gh');

  const selfSearch = service.searchLoomaConnectRecipients({ query: 'esi.mansa@looma.com', currency: 'GHS' });
  assert.equal(selfSearch.length, 0);

  // 2. Send directly by Email (no recipientAccountId passed) -> server resolves & posts double-entry transfer
  const esiBefore = BigInt(service.getAccount('acc_personal_esi_ghs').balance.availableMinor);
  const amaBefore = BigInt(service.getAccount('acc_personal_ama_ghs').balance.availableMinor);

  const txEmail = service.executeTransfer({
    senderAccountId: 'acc_personal_esi_ghs',
    recipientQuery: 'ama.osei@looma.com',
    transferChannel: 'INTERNAL_LEDGER',
    recipientLabel: '',
    recipientIdentifier: '',
    currency: 'GHS',
    amountMinor: 12500n, // GH₵125.00
    description: 'Dinner reimbursement',
    idempotencyKey: 'test-connect-email-01',
  });
  assert.equal(txEmail.status, 'SUCCEEDED');
  assert.equal(txEmail.feeMinor, '63'); // 0.50% of GH₵125.00 -> GH₵0.63
  assert.equal(txEmail.destinationAccountId, 'acc_personal_ama_ghs');
  assert.match(txEmail.destinationAccountLabel || '', /Ama Osei/);
  assert.match(txEmail.destinationAccountLabel || '', /ama\.osei@looma\.com/);
  assert.equal(esiBefore - BigInt(service.getAccount('acc_personal_esi_ghs').balance.availableMinor), 12563n);
  assert.equal(BigInt(service.getAccount('acc_personal_ama_ghs').balance.availableMinor) - amaBefore, 12500n);

  // 3. Send directly by Full Name (no recipientAccountId passed)
  const kofiBefore = BigInt(service.getAccount('acc_personal_kofi_ghs').balance.availableMinor);
  const txName = service.executeTransfer({
    senderAccountId: 'acc_personal_esi_ghs',
    recipientQuery: 'Kofi Boateng',
    transferChannel: 'INTERNAL_LEDGER',
    recipientLabel: '',
    recipientIdentifier: '',
    currency: 'GHS',
    amountMinor: 7500n, // GH₵75.00
    description: 'Book club split',
    idempotencyKey: 'test-connect-name-01',
  });
  assert.equal(txName.destinationAccountId, 'acc_personal_kofi_ghs');
  assert.equal(BigInt(service.getAccount('acc_personal_kofi_ghs').balance.availableMinor) - kofiBefore, 7500n);

  // 4. Reject sending to self, missing currency wallet, unknown recipient, or unowned sender account
  assert.throws(
    () =>
      service.executeTransfer({
        senderAccountId: 'acc_personal_esi_ghs',
        recipientQuery: 'esi.mansa@looma.com',
        transferChannel: 'INTERNAL_LEDGER',
        recipientLabel: '',
        recipientIdentifier: '',
        currency: 'GHS',
        amountMinor: 1000n,
        description: 'Self send',
        idempotencyKey: 'test-connect-self',
      }),
    /yourself/i
  );

  assert.throws(
    () =>
      service.executeTransfer({
        senderAccountId: 'acc_personal_esi_usd',
        recipientQuery: 'ama.osei@looma.com',
        transferChannel: 'INTERNAL_LEDGER',
        recipientLabel: '',
        recipientIdentifier: '',
        currency: 'USD',
        amountMinor: 1000n,
        description: 'Currency mismatch check',
        idempotencyKey: 'test-connect-currency-miss',
      }),
    /do not have an active USD wallet/i
  );

  assert.throws(
    () =>
      service.executeTransfer({
        senderAccountId: 'acc_personal_ama_ghs', // Not owned by Esi
        recipientQuery: 'Kofi Boateng',
        transferChannel: 'INTERNAL_LEDGER',
        recipientLabel: '',
        recipientIdentifier: '',
        currency: 'GHS',
        amountMinor: 1000n,
        description: 'Unauthorized sender',
        idempotencyKey: 'test-connect-unauth',
      }),
    /own financial accounts/i
  );

  assert.equal(service.ledger.verifyLedgerIntegrity().valid, true);
});

test('BANK TRANSFER: Personal user initiates direct bank transfer with Account Number, Bank Name, and SWIFT/BIC', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_esi_personal_05');
  const esiBefore = BigInt(service.getAccount('acc_personal_esi_ghs').balance.availableMinor);

  const txBank = service.executeTransfer({
    senderAccountId: 'acc_personal_esi_ghs',
    transferChannel: 'BANK_TRANSFER',
    recipientLabel: 'Kwame Mensah (Ecobank Ghana)',
    recipientIdentifier: 'Acc: 1441002938102 · SWIFT: ECOCGHAC',
    currency: 'GHS',
    amountMinor: 50000n, // GH₵500.00
    description: 'Direct bank transfer to Kwame Mensah at Ecobank Ghana (SWIFT: ECOCGHAC)',
    idempotencyKey: 'test-bank-transfer-01',
  });

  assert.equal(txBank.status, 'SUCCEEDED');
  assert.equal(txBank.channel, 'BANK_TRANSFER');
  assert.equal(txBank.metadata?.recipientLabel, 'Kwame Mensah (Ecobank Ghana)');
  assert.equal(txBank.metadata?.recipientIdentifier, 'Acc: 1441002938102 · SWIFT: ECOCGHAC');
  assert.equal(txBank.feeMinor, '625'); // 1.25% fee (Tier 2 BANK_TRANSFER) on GH₵500.00 -> GH₵6.25
  assert.equal(esiBefore - BigInt(service.getAccount('acc_personal_esi_ghs').balance.availableMinor), 50625n);

  // Settlement payable double-entry ledger verification
  const settlementPayableLedgerId = (service as any).getSystemLedgerAccount('SETTLEMENT_PAYABLE', 'GHS');
  const settlementBalance = service.ledger.getAccountBalance(settlementPayableLedgerId);
  assert.equal(settlementBalance.postedBalanceMinor >= 50000n, true);

  assert.equal(service.ledger.verifyLedgerIntegrity().valid, true);
});

test('App-domain URL helpers & QR matrix: normalize legacy slugs, build live app-domain URLs, and generate deterministic QR matrices', () => {
  assert.equal(extractAppPayPath('/pay/aburi-espresso-box'), '/pay/aburi-espresso-box');
  assert.equal(extractAppPayPath('https://pay.looma.com/l/aburi-espresso-box'), '/pay/aburi-espresso-box');
  assert.equal(extractAppPayPath('https://pay.looma.com/u/esi-dinner-split'), '/pay/esi-dinner-split');
  assert.equal(extractAppPayPath('/checkout/pi_abc123'), '/checkout/pi_abc123');
  assert.equal(extractPaySlug('/pay/aburi-espresso-box'), 'aburi-espresso-box');

  const appOrigin = 'https://ais-dev-example.run.app';
  assert.equal(
    buildAppDomainUrl('/pay/aburi-espresso-box', appOrigin),
    'https://ais-dev-example.run.app/pay/aburi-espresso-box'
  );
  assert.equal(
    buildAppDomainUrl('/checkout/pi_abc123', `${appOrigin}/`),
    'https://ais-dev-example.run.app/checkout/pi_abc123'
  );
  assert.equal(
    formatDisplayDomainUrl('/pay/aburi-espresso-box', appOrigin),
    'ais-dev-example.run.app/pay/aburi-espresso-box'
  );

  // Deterministic 21x21 QR matrix with finder patterns in three corners
  const qr1 = buildQrMatrix('https://ais-dev-example.run.app/pay/aburi-espresso-box', 21);
  const qr2 = buildQrMatrix('https://ais-dev-example.run.app/pay/aburi-espresso-box', 21);
  assert.equal(qr1.length, 21);
  assert.equal(qr1[0].length, 21);
  assert.deepEqual(qr1, qr2);
  assert.equal(qr1[0][0], true);
  assert.equal(qr1[0][20], true);
  assert.equal(qr1[20][0], true);
});

test('Public Hosted Checkout & Payment Link projections: resolve by slug/id, omit private internal fields, and settle safely', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });

  // 1. Seeded business payment link resolves by slug using relative app-domain path
  const pubLink = service.getPublicPaymentLinkBySlug('aburi-espresso-box');
  assert.ok(pubLink);
  assert.equal(pubLink.urlSlug, '/pay/aburi-espresso-box');
  assert.equal(pubLink.ownerName, 'Accra Artisan Roasters');
  assert.equal('destinationAccountId' in pubLink, false);
  assert.equal('ownerId' in pubLink, false);

  // 2. Newly created payment link also uses clean /pay/:slug path
  service.switchActiveUser('usr_esi_personal_05');
  const created = service.createPaymentLink({
    ownerType: 'PERSONAL',
    destinationAccountId: 'acc_personal_esi_ghs',
    title: 'Studio Rent Split',
    description: 'Monthly shared workspace rent',
    currency: 'GHS',
    amountMinor: 32000n,
  });
  assert.ok(created.urlSlug.startsWith('/pay/studio-rent-split-'));
  const resolvedCreated = service.getPublicPaymentLinkBySlug(extractPaySlug(created.urlSlug));
  assert.ok(resolvedCreated);
  assert.equal(resolvedCreated.id, created.id);

  // 3. Public Checkout Intent projection omits merchantAccountId and settles via external clearing cleanly
  service.switchActiveUser('usr_kwame_mensah_01');
  const intent = service.createPaymentIntent({
    merchantBusinessId: 'biz_accra_roasters_01',
    orderReference: 'INV-PUB-404',
    currency: 'GHS',
    amountMinor: 15000n,
    description: 'Specialty Roast Sampler',
    customerName: 'Abena Osei',
    customerEmail: 'abena@example.gh',
  });
  const pubIntent = service.getPublicPaymentIntentById(intent.id);
  assert.ok(pubIntent);
  assert.equal(pubIntent.checkoutPath, `/checkout/${intent.id}`);
  assert.equal('merchantAccountId' in pubIntent, false);
  assert.equal('merchantBusinessId' in pubIntent, false);

  const kwamePersonalBefore = BigInt(service.getAccount('acc_personal_ghs_01').balance.availableMinor);
  // Non-Looma user attempting LOOMA_WALLET must be rejected (no account found)
  assert.throws(
    () =>
      service.confirmPaymentIntent({
        paymentIntentId: intent.id,
        paymentMethod: 'LOOMA_WALLET',
        payerIdentifier: 'guest@example.gh',
        simulateOutcome: 'SUCCEED',
        useExternalClearing: true,
      }),
    /No Looma Pay account found/i
  );
  // Existing Looma user without authenticated session must sign in
  assert.throws(
    () =>
      service.confirmPaymentIntent({
        paymentIntentId: intent.id,
        paymentMethod: 'LOOMA_WALLET',
        payerIdentifier: 'esi.mansa@looma.com',
        simulateOutcome: 'SUCCEED',
        useExternalClearing: true,
      }),
    /Sign in to your Looma Pay account/i
  );
  assert.equal(
    BigInt(service.getAccount('acc_personal_ghs_01').balance.availableMinor),
    kwamePersonalBefore
  );

  // Authenticated Looma user paying with LOOMA_WALLET succeeds and debits their GHS wallet
  service.switchActiveUser('usr_esi_personal_05');
  const esiBeforeWalletPay = BigInt(service.getAccount('acc_personal_esi_ghs').balance.availableMinor);
  const confirmed = service.confirmPaymentIntent({
    paymentIntentId: intent.id,
    paymentMethod: 'LOOMA_WALLET',
    payerIdentifier: 'esi.mansa@looma.com',
    simulateOutcome: 'SUCCEED',
    useExternalClearing: false,
  });
  assert.equal(confirmed.intent.status, 'SUCCEEDED');
  assert.equal(
    esiBeforeWalletPay - BigInt(service.getAccount('acc_personal_esi_ghs').balance.availableMinor),
    15000n
  );
  assert.equal(service.ledger.verifyLedgerIntegrity().valid, true);
});

test('Looma Transfer Summary Fee Engine: calculates exact amount-tiered percentage fees and total sending in BigInt minor units', () => {
  // Looma Connect tiers: <=100 -> 0.25%, 100.01-1000 -> 0.50%, >1000 -> 0.75%
  const q1 = calculateTransferFeeQuote(10000n, 'GHS', 'INTERNAL_LEDGER'); // GH₵100.00
  assert.equal(q1.ratePercentLabel, '0.25%');
  assert.equal(q1.feeMinor, 25n);
  assert.equal(q1.totalSendingMinor, 10025n);
  assert.equal(q1.formattedFee, 'GH₵0.25');
  assert.equal(q1.formattedTotalSending, 'GH₵100.25');

  const q2 = calculateTransferFeeQuote(50000n, 'GHS', 'INTERNAL_LEDGER'); // GH₵500.00
  assert.equal(q2.ratePercentLabel, '0.50%');
  assert.equal(q2.feeMinor, 250n);
  assert.equal(q2.totalSendingMinor, 50250n);
  assert.equal(q2.formattedTotalSending, 'GH₵502.50');

  const q3 = calculateTransferFeeQuote(150000n, 'GHS', 'INTERNAL_LEDGER'); // GH₵1,500.00
  assert.equal(q3.ratePercentLabel, '0.75%');
  assert.equal(q3.feeMinor, 1125n);
  assert.equal(q3.totalSendingMinor, 151125n);
  assert.equal(q3.formattedTotalSending, 'GH₵1,511.25');

  // Mobile Money & Bank Transfer tiers
  const momo = calculateTransferFeeQuote(50000n, 'GHS', 'MOBILE_MONEY'); // 1.00%
  assert.equal(momo.ratePercentLabel, '1.00%');
  assert.equal(momo.feeMinor, 500n);
  assert.equal(momo.totalSendingMinor, 50500n);

  const bank = calculateTransferFeeQuote(200000n, 'USD', 'BANK_TRANSFER'); // 1.50%
  assert.equal(bank.ratePercentLabel, '1.50%');
  assert.equal(bank.feeMinor, 3000n);
  assert.equal(bank.formattedTotalSending, '$2,030.00');

  // Partial / empty / invalid live inputs
  assert.equal(safeParseTransferAmountMinor('', 'GHS'), 0n);
  assert.equal(safeParseTransferAmountMinor('250.', 'GHS'), 25000n);
  assert.equal(safeParseTransferAmountMinor('abc', 'GHS'), null);
  assert.equal(resolveTransferFeeRule('INTERNAL_LEDGER', 0n).ratePercentLabel, '0.25%');
});

test('Payment Method Providers: rail-accurate masking, expiry validation, and platform addPaymentMethod integration', () => {
  // 1. Provider catalog covers all three payment method types
  const banks = getProvidersForType('BANK_ACCOUNT');
  const cards = getProvidersForType('TOKENIZED_CARD');
  const momos = getProvidersForType('MOBILE_MONEY');
  assert.ok(banks.some((b) => b.id === 'bank_chase_us' && b.bankRail === 'US_ACH' && b.codeRequired));
  assert.ok(banks.some((b) => b.id === 'bank_barclays_uk' && b.bankRail === 'UK_FPS' && b.codeRequired));
  assert.ok(banks.some((b) => b.id === 'bank_revolut_eu' && b.bankRail === 'EU_SEPA'));
  assert.ok(cards.some((c) => c.id === 'card_visa'));
  assert.ok(momos.some((m) => m.id === 'momo_mpesa_ke' && m.dialPrefix === '+254'));

  // 2. Last-4 extraction & expiry validation
  assert.equal(extractLast4Digits('4242 4242 4242 9876'), '9876');
  assert.equal(extractLast4Digits('DE89 3704 0044 0532 0130 00'), '3000');
  assert.equal(extractLast4Digits('12'), '12');
  assert.equal(isValidCardExpiry('08/29'), true);
  assert.equal(isValidCardExpiry('12/31'), true);
  assert.equal(isValidCardExpiry('13/29'), false);
  assert.equal(isValidCardExpiry('00/29'), false);
  assert.equal(isValidCardExpiry('8/29'), false);

  // 3. Provider-accurate masked identifier formatting
  assert.equal(
    formatMaskedPaymentIdentifier({
      methodType: 'BANK_ACCOUNT',
      provider: 'Chase Bank (ACH)',
      providerId: 'bank_chase_us',
      identifierLast4: '0004829104421',
      currency: 'USD',
    }),
    'ACH •••• 4421'
  );
  assert.equal(
    formatMaskedPaymentIdentifier({
      methodType: 'BANK_ACCOUNT',
      provider: 'Ecobank Ghana',
      providerId: 'bank_ecobank_gh',
      identifierLast4: '1441002388210',
      currency: 'GHS',
    }),
    'GHIPSS •••• 8210'
  );
  assert.equal(
    formatMaskedPaymentIdentifier({
      methodType: 'BANK_ACCOUNT',
      provider: 'Barclays UK (FPS)',
      providerId: 'bank_barclays_uk',
      identifierLast4: '40812944',
      currency: 'GBP',
    }),
    'FPS •••• 2944'
  );
  assert.equal(
    formatMaskedPaymentIdentifier({
      methodType: 'BANK_ACCOUNT',
      provider: 'Revolut EU (SEPA)',
      providerId: 'bank_revolut_eu',
      identifierLast4: 'DE89 3704 0044 0532 0130 00',
      currency: 'EUR',
    }),
    'SEPA •••• 3000'
  );
  assert.equal(
    formatMaskedPaymentIdentifier({
      methodType: 'TOKENIZED_CARD',
      provider: 'Visa',
      providerId: 'card_visa',
      identifierLast4: '4242',
      currency: 'USD',
      expiry: '08/29',
    }),
    'Visa •••• 4242 · Exp 08/29'
  );
  assert.equal(
    formatMaskedPaymentIdentifier({
      methodType: 'MOBILE_MONEY',
      provider: 'M-Pesa Kenya',
      providerId: 'momo_mpesa_ke',
      identifierLast4: '0712 345 678',
      currency: 'KES',
    }),
    '+254 ••• ••• 5678'
  );
  assert.equal(findPaymentProvider('OPay Nigeria', 'MOBILE_MONEY')?.dialPrefix, '+234');

  // 4. Platform addPaymentMethod persists provider-specific masks & rejects <4 digits
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_esi_personal_05');

  const chase = service.addPaymentMethod({
    methodType: 'BANK_ACCOUNT',
    provider: 'Chase Bank (ACH)',
    providerId: 'bank_chase_us',
    label: 'Chase Checking',
    identifierLast4: '4421',
    currency: 'USD',
  });
  assert.equal(chase.maskedIdentifier, 'ACH •••• 4421');

  const visa = service.addPaymentMethod({
    methodType: 'TOKENIZED_CARD',
    provider: 'Visa',
    providerId: 'card_visa',
    label: 'Travel Visa',
    identifierLast4: '4242',
    currency: 'USD',
    expiry: '08/29',
  });
  assert.equal(visa.maskedIdentifier, 'Visa •••• 4242 · Exp 08/29');

  const mpesa = service.addPaymentMethod({
    methodType: 'MOBILE_MONEY',
    provider: 'M-Pesa Kenya',
    providerId: 'momo_mpesa_ke',
    label: 'Nairobi M-Pesa',
    identifierLast4: '5678',
    currency: 'KES',
  });
  assert.equal(mpesa.maskedIdentifier, '+254 ••• ••• 5678');

  assert.throws(
    () =>
      service.addPaymentMethod({
        methodType: 'BANK_ACCOUNT',
        provider: 'Chase Bank (ACH)',
        providerId: 'bank_chase_us',
        label: 'Invalid',
        identifierLast4: '12',
        currency: 'USD',
      }),
    /4 digits/i
  );
});

test('ACCOUNT CHECKOUTS: Every Personal & Business account auto-provisions a unique, modifiable, non-deletable checkout', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });

  // 1. New Personal user gets an account + permanent unique checkout
  const pReg = service.registerAccount({
    accountType: 'PERSONAL',
    fullName: 'Abena Boateng',
    email: 'abena.boateng@example.com',
    password: 'StrongPassword2026!',
    defaultCurrency: 'GHS',
  });
  const pSnap = service.runAsUser(pReg.user.id, () =>
    service.getFullPlatformSnapshot({ scopeForUser: true })
  );
  assert.equal(pSnap.accounts.length, 1);
  const pAcc1 = pSnap.accounts[0];
  assert.ok(pAcc1.defaultCheckoutId && pAcc1.defaultCheckoutId.startsWith('chk_'));
  assert.equal(pSnap.paymentIntents.length, 1);
  const pChk1 = pSnap.paymentIntents[0];
  assert.equal(pChk1.id, pAcc1.defaultCheckoutId);
  assert.equal(pChk1.isAccountDefault, true);
  assert.equal(pChk1.deletable, false);

  // 2. Opening a second Personal currency account does NOT create a duplicate default checkout
  const pAcc2 = service.runAsUser(pReg.user.id, () =>
    service.createNewAccount({
      ownerType: 'USER',
      accountType: 'PERSONAL',
      currency: 'USD',
      label: 'Freelance USD',
    })
  );
  assert.equal(pAcc2.defaultCheckoutId, undefined);
  const pSnapAfter = service.runAsUser(pReg.user.id, () =>
    service.getFullPlatformSnapshot({ scopeForUser: true })
  );
  assert.equal(pSnapAfter.paymentIntents.filter((i) => i.isAccountDefault).length, 1);

  // 3. Account default checkout IS modifiable by its owner, CANNOT be deleted, and CANNOT be edited by another user
  const updatedChk = service.runAsUser(pReg.user.id, () =>
    service.updatePaymentIntent({
      paymentIntentId: pAcc1.defaultCheckoutId!,
      description: 'Abena Design Retainer',
      amountMinor: 35000n,
    })
  );
  assert.equal(updatedChk.description, 'Abena Design Retainer');
  assert.equal(updatedChk.amountMinor, '35000');

  service.runAsUser(pReg.user.id, () => {
    assert.throws(
      () => service.deletePaymentIntent(pAcc1.defaultCheckoutId!),
      /cannot be deleted/i
    );
  });

  service.runAsUser('usr_esi_personal_05', () => {
    assert.throws(
      () =>
        service.updatePaymentIntent({
          paymentIntentId: pAcc1.defaultCheckoutId!,
          description: 'Unauthorized Tamper',
        }),
      /permission to manage this checkout/i
    );
  });

  // 4. New Business account also auto-provisions one unique permanent non-deletable checkout, and opening a second treasury account reuses it
  const bReg = service.registerAccount({
    accountType: 'BUSINESS',
    fullName: 'Kweku Mensah',
    email: 'kweku@studioaccra.gh',
    password: 'StrongPassword2026!',
    defaultCurrency: 'GHS',
    businessName: 'Studio Accra Ltd',
    industry: 'Professional Services',
    annualRevenue: '$50,000–$99,999',
    employeeCount: '2–5',
  });
  const bSnap = service.runAsUser(bReg.user.id, () =>
    service.getFullPlatformSnapshot({ scopeForUser: true })
  );
  assert.equal(bSnap.accounts.length, 1);
  assert.ok(bSnap.accounts[0].defaultCheckoutId?.startsWith('chk_'));
  const bChk = bSnap.paymentIntents[0];
  assert.equal(bChk.isAccountDefault, true);
  assert.equal(bChk.deletable, false);

  const bAcc2 = service.runAsUser(bReg.user.id, () =>
    service.createNewAccount({
      ownerType: 'BUSINESS',
      accountType: 'MERCHANT',
      currency: 'USD',
      label: 'Studio Accra USD',
    })
  );
  assert.equal(bAcc2.defaultCheckoutId, undefined);
  const bSnapAfter = service.runAsUser(bReg.user.id, () =>
    service.getFullPlatformSnapshot({ scopeForUser: true })
  );
  assert.equal(bSnapAfter.paymentIntents.filter((i) => i.isAccountDefault).length, 1);

  service.runAsUser(bReg.user.id, () => {
    assert.throws(() => service.deletePaymentIntent(bChk.id), /cannot be deleted/i);
  });
});

test('OPTIONAL INVOICES & OWNER BRANDING: Checkout works without upfront invoice, auto-generates invoice on payment, and persists Owner branding', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_kwame_mensah_01'); // Owner
  const bizId = 'biz_accra_roasters_01';

  // 1. Create checkout WITHOUT any invoice number
  const noInvIntent = service.createPaymentIntent({
    merchantBusinessId: bizId,
    currency: 'GHS',
    amountMinor: 25000n,
    description: 'Single Origin Tasting Flight',
  });
  assert.equal(noInvIntent.orderReference, '');
  assert.equal(noInvIntent.linkedInvoiceNumber, undefined);
  assert.equal(noInvIntent.generatedInvoiceNumber, undefined);

  // Confirming payment auto-generates an INV-... invoice number and keeps ledger balanced
  const confirmed = service.confirmPaymentIntent({
    paymentIntentId: noInvIntent.id,
    paymentMethod: 'MTN_MOMO_GH',
    payerIdentifier: '+233248914402',
  });
  assert.equal(confirmed.intent.status, 'SUCCEEDED');
  assert.ok(confirmed.intent.generatedInvoiceNumber?.startsWith('INV-'));
  assert.equal(service.ledger.verifyLedgerIntegrity().valid, true);

  // 2. Owner customizes Checkout Display Name, Payment Link Display Name, Icon, and Accent Color
  service.updateBusinessSettings({
    businessId: bizId,
    displayName: 'Accra Artisan Roasters',
    payoutDestinationBank: 'Ecobank Ghana',
    payoutDestinationAccountMasked: 'GH44 ECOB **** 8821',
    checkoutBrandName: 'Roasters Direct Checkout',
    paymentLinkBrandName: 'Roasters Express Pay',
    checkoutIcon: 'coffee',
    checkoutAccentColor: 'emerald',
  });

  // 3. New checkout & payment link inherit business branding (and support per-item customBrandName overrides)
  const brandedCheckout = service.createPaymentIntent({
    merchantBusinessId: bizId,
    currency: 'GHS',
    amountMinor: 12000n,
    description: 'Barista Workshop Ticket',
  });
  const pubCheckout = service.getPublicPaymentIntentById(brandedCheckout.id);
  assert.ok(pubCheckout);
  assert.equal(pubCheckout.merchantName, 'Roasters Direct Checkout');
  assert.equal(pubCheckout.brandIcon, 'coffee');
  assert.equal(pubCheckout.brandAccentColor, 'emerald');

  const customLink = service.createPaymentLink({
    ownerType: 'BUSINESS',
    destinationAccountId: 'acc_business_ghs_01',
    title: 'Pop-up Espresso Tasting',
    description: 'Weekend pop-up ticket',
    currency: 'GHS',
    amountMinor: 8500n,
    customBrandName: 'Roasters Pop-Up Bar',
  });
  const pubLink = service.getPublicPaymentLinkBySlug(customLink.urlSlug);
  assert.ok(pubLink);
  assert.equal(pubLink.ownerName, 'Roasters Pop-Up Bar');
  assert.equal(pubLink.brandIcon, 'coffee');
  assert.equal(pubLink.brandAccentColor, 'emerald');

  // 4. Non-Owner (Finance Staff) cannot modify Business branding settings
  service.runAsUser('usr_kofi_staff_03', () => {
    assert.throws(
      () =>
        service.updateBusinessSettings({
          businessId: bizId,
          displayName: 'Hijacked',
          payoutDestinationBank: 'Ecobank Ghana',
          payoutDestinationAccountMasked: 'GH44 ECOB **** 8821',
          checkoutBrandName: 'Hijacked Checkout',
        }),
      /Owner/i
    );
  });
});

test('CRUD: Personal and Business accounts support opening wallets in all 6 core currencies including NGN and KES', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });

  service.switchActiveUser('usr_esi_personal_05');
  const personalNgn = service.createNewAccount({
    ownerType: 'USER',
    accountType: 'PERSONAL',
    currency: 'NGN',
    label: 'Lagos Spending',
  });
  const personalKes = service.createNewAccount({
    ownerType: 'USER',
    accountType: 'PERSONAL',
    currency: 'KES',
    label: 'Nairobi Travel',
  });
  assert.equal(personalNgn.currency, 'NGN');
  assert.equal(personalKes.currency, 'KES');

  service.switchActiveUser('usr_kwame_mensah_01');
  const bizNgn = service.createNewAccount({
    ownerType: 'BUSINESS',
    accountType: 'MERCHANT',
    currency: 'NGN',
    label: 'Nigeria Settlements',
  });
  const bizKes = service.createNewAccount({
    ownerType: 'BUSINESS',
    accountType: 'MERCHANT',
    currency: 'KES',
    label: 'Kenya Collections',
  });
  assert.equal(bizNgn.currency, 'NGN');
  assert.equal(bizKes.currency, 'KES');
});

