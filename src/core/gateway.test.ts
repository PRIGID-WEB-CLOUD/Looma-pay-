import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import {
  appendReferenceToCallbackUrl,
  assertSafeOutboundWebhookUrl,
  mapIntentStatusToGatewayStatus,
  parseGatewayAmountToMinor,
  sanitizeGatewayEmail,
  sanitizeGatewayMetadata,
  sanitizeGatewayReference,
  signRawWebhookBodyHmacSha256,
  verifyRawWebhookBodyHmacSha256,
} from './gateway';
import { LoomaPayPlatformService } from './platform';
import { verifyWebhookSignature } from './compliance';

test('parseGatewayAmountToMinor parses integer minor units and decimal strings without floats', () => {
  assert.equal(parseGatewayAmountToMinor({ amount: 25000, currency: 'GHS' }), 25000n);
  assert.equal(parseGatewayAmountToMinor({ amount: '25000', currency: 'GHS' }), 25000n);
  assert.equal(parseGatewayAmountToMinor({ amount: '250.50', currency: 'GHS' }), 25050n);
  assert.equal(parseGatewayAmountToMinor({ amountMinor: '99900', currency: 'USD' }), 99900n);
  assert.equal(parseGatewayAmountToMinor({ amountDisplay: '149.95', currency: 'USD' }), 14995n);

  // Reject floating-point numbers and zero/negative values
  assert.throws(() => parseGatewayAmountToMinor({ amount: 250.5, currency: 'GHS' }), /integer in minor units/i);
  assert.throws(() => parseGatewayAmountToMinor({ amount: 0, currency: 'GHS' }), /greater than zero/i);
  assert.throws(() => parseGatewayAmountToMinor({ amount: -100, currency: 'GHS' }), /greater than zero/i);
  assert.throws(() => parseGatewayAmountToMinor({ amount: 'abc', currency: 'GHS' }), /Invalid payment amount/i);
});

test('sanitizeGatewayReference, sanitizeGatewayEmail, and sanitizeGatewayMetadata enforce strict input hygiene', () => {
  assert.equal(sanitizeGatewayReference('LOOMA-ORD_2026:9042'), 'LOOMA-ORD_2026:9042');
  assert.throws(() => sanitizeGatewayReference('ab'), /3–96 characters/);
  assert.throws(() => sanitizeGatewayReference('bad/ref?x=1'), /3–96 characters/);

  assert.equal(sanitizeGatewayEmail('  Buyer@Looma.com  '), 'buyer@looma.com');
  assert.throws(() => sanitizeGatewayEmail('not-an-email'), /valid customer email/i);

  const payload = JSON.parse('{"orderId":"ord_42","__proto__":{"polluted":true},"nested":{"constructor":"bad","ok":1}}');
  const clean = sanitizeGatewayMetadata(payload);
  assert.deepEqual(clean, { orderId: 'ord_42', nested: { ok: 1 } });
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('appendReferenceToCallbackUrl safely appends reference query param and blocks unsafe protocols', () => {
  assert.equal(
    appendReferenceToCallbackUrl('https://looma-commerce.app/checkout/callback', 'REF-1001'),
    'https://looma-commerce.app/checkout/callback?reference=REF-1001'
  );
  assert.equal(
    appendReferenceToCallbackUrl('https://looma-commerce.app/callback?store=accra', 'REF-1001'),
    'https://looma-commerce.app/callback?store=accra&reference=REF-1001'
  );
  assert.equal(
    appendReferenceToCallbackUrl('http://localhost:5173/callback', 'REF-1001'),
    'http://localhost:5173/callback?reference=REF-1001'
  );
  assert.throws(
    () => appendReferenceToCallbackUrl('javascript:alert(1)', 'REF-1001'),
    /https:\/\//i
  );
  assert.throws(
    () => appendReferenceToCallbackUrl('http://evil.example.com/cb', 'REF-1001'),
    /https:\/\//i
  );
});

test('mapIntentStatusToGatewayStatus maps internal statuses to standard gateway states', () => {
  assert.equal(mapIntentStatusToGatewayStatus('SUCCEEDED'), 'paid');
  assert.equal(mapIntentStatusToGatewayStatus('CREATED'), 'pending');
  assert.equal(mapIntentStatusToGatewayStatus('REQUIRES_ACTION'), 'pending');
  assert.equal(mapIntentStatusToGatewayStatus('PROCESSING'), 'pending');
  assert.equal(mapIntentStatusToGatewayStatus('FAILED'), 'failed');
  assert.equal(mapIntentStatusToGatewayStatus('CANCELLED'), 'failed');
  assert.equal(mapIntentStatusToGatewayStatus('EXPIRED'), 'failed');
  assert.equal(mapIntentStatusToGatewayStatus('SUCCEEDED', true), 'refunded');
});

test('assertSafeOutboundWebhookUrl allows Looma Commerce HTTPS URL and blocks internal/private hosts', () => {
  const valid = assertSafeOutboundWebhookUrl(
    'https://looma-commerce-api.prigidcollection.workers.dev/api/payments/webhook/looma-pay'
  );
  assert.equal(valid.hostname, 'looma-commerce-api.prigidcollection.workers.dev');

  const blocked = [
    'http://looma-commerce-api.prigidcollection.workers.dev/api/payments/webhook/looma-pay',
    'https://localhost/webhook',
    'https://127.0.0.1/webhook',
    'https://169.254.169.254/latest/meta-data/',
    'https://10.0.0.1/internal',
    'https://192.168.1.5/hook',
    'https://172.16.0.10/hook',
    'https://[::1]/hook',
    'https://service.internal/hook',
    'https://printer.local/hook',
    'https://user:pass@example.com/hook',
  ];
  for (const url of blocked) {
    assert.throws(() => assertSafeOutboundWebhookUrl(url), `Expected ${url} to be blocked`);
  }
});

test('raw-body HMAC-SHA256 signing and timing-safe verification', () => {
  const secret = 'whsec_shared_looma_commerce_secret_12345';
  const body = JSON.stringify({ event: 'payment.succeeded', data: { reference: 'ORD-1', amount: 15000 } });
  const sig = signRawWebhookBodyHmacSha256(body, secret);
  assert.equal(sig.length, 64);
  assert.equal(verifyRawWebhookBodyHmacSha256(body, sig, secret), true);
  assert.equal(verifyRawWebhookBodyHmacSha256(`${body} `, sig, secret), false);
  assert.equal(verifyRawWebhookBodyHmacSha256(body, sig, 'wrong-secret'), false);
  assert.equal(verifyRawWebhookBodyHmacSha256(body, 'not-hex', secret), false);
});

test('Standard Payment Gateway full lifecycle: initialize -> checkout/:reference -> signed webhook -> verify -> refund', async () => {
  const platform = new LoomaPayPlatformService({ seedDemoData: true });
  const capturedWebhooks: Array<{ url: string; headers: Record<string, string>; body: string }> = [];

  platform.setWebhookTransport(async ({ url, headers, body }) => {
    capturedWebhooks.push({ url, headers, body });
    return { status: 200, ok: true };
  });

  // 1. Register business account & issue secret API key
  const bizLogin = platform.registerAccount({
    accountType: 'BUSINESS',
    fullName: 'Kwame Boateng',
    email: 'kwame.gateway@loomacommerce.com',
    password: 'StrongPassword123!',
    defaultCurrency: 'GHS',
    businessName: 'Looma Commerce Ghana Ltd',
    industry: 'Retail & Commerce',
    annualRevenue: '$100,000–$499,999',
    employeeCount: '11–50',
  });
  const bizSnapshot = platform.runAsUser(bizLogin.user.id, () =>
    platform.getFullPlatformSnapshot({ scopeForUser: true })
  );
  const businessId = bizSnapshot.businesses[0].id;

  const keyPair = platform.runAsUser(bizLogin.user.id, () =>
    platform.createBusinessApiKeyPair({
      businessId,
      label: 'Looma Commerce Live Gateway',
    })
  );

  // Secret key authenticates; publishable key is rejected for SECRET-only operations
  assert.equal(platform.authenticateThirdPartyApiKey(keyPair.secretKeyOnce, 'SECRET')?.businessId, businessId);
  assert.equal(platform.authenticateThirdPartyApiKey(keyPair.publishableKey, 'SECRET'), null);

  // 2. Register Looma Commerce webhook with shared secret; verify unsafe URL is blocked
  const sharedWebhookSecret = 'whsec_looma_commerce_shared_99887766';
  const loomaWebhookUrl =
    'https://looma-commerce-api.prigidcollection.workers.dev/api/payments/webhook/looma-pay';

  assert.throws(() =>
    platform.runAsUser(bizLogin.user.id, () =>
      platform.createBusinessWebhookEndpoint({
        businessId,
        url: 'https://169.254.169.254/metadata',
      })
    )
  );

  platform.runAsUser(bizLogin.user.id, () =>
    platform.createBusinessWebhookEndpoint({
      businessId,
      url: loomaWebhookUrl,
      subscribedEvents: ['payment.succeeded', 'payment.refunded'],
      signingSecret: sharedWebhookSecret,
    })
  );

  // 3. Initialize Payment
  const ref = `LOOMA-TEST-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const initResult = platform.initializeGatewayPayment({
    businessId,
    amountMinor: 42500n,
    currency: 'GHS',
    email: 'buyer@loomacommerce.com',
    customerName: 'Kofi Mensah',
    reference: ref,
    callbackUrl: 'https://looma-commerce.app/checkout/return?source=web',
    metadata: { orderId: 'ord_test_777', channel: 'looma-commerce' },
  });

  assert.equal(initResult.reference, ref);
  assert.equal(initResult.checkoutPath, `/checkout/${encodeURIComponent(ref)}`);
  assert.equal(
    initResult.callbackUrlWithReference,
    `https://looma-commerce.app/checkout/return?source=web&reference=${ref}`
  );

  // Duplicate reference must be rejected
  assert.throws(
    () =>
      platform.initializeGatewayPayment({
        businessId,
        amountMinor: 42500n,
        currency: 'GHS',
        reference: ref,
      }),
    /Duplicate payment reference/i
  );

  // 4. Hosted Checkout Page resolution by reference
  const publicCheckout = platform.getPublicPaymentIntentById(ref);
  assert.ok(publicCheckout);
  assert.equal(publicCheckout.reference, ref);
  assert.equal(
    publicCheckout.callbackRedirectUrl,
    `https://looma-commerce.app/checkout/return?source=web&reference=${ref}`
  );

  // 5. Verify before payment -> pending
  const beforeVerify = platform.verifyGatewayPayment(businessId, ref);
  assert.ok(beforeVerify);
  assert.equal(beforeVerify.status, 'pending');
  assert.equal(beforeVerify.paid, false);
  assert.equal(beforeVerify.amount, 42500);
  assert.equal(beforeVerify.currency, 'GHS');

  // 6. Buyer completes hosted checkout payment
  capturedWebhooks.length = 0;
  platform.confirmPaymentIntent({
    paymentIntentId: ref,
    paymentMethod: 'MTN_MOMO_GH',
    payerIdentifier: '+233 24 891 4402',
    simulateOutcome: 'SUCCEED',
    useExternalClearing: true,
  });

  // Allow microtask dispatch of async outbound webhook transport
  await new Promise((r) => setTimeout(r, 20));

  const paidWebhook = capturedWebhooks.find(
    (w) => w.url === loomaWebhookUrl && w.headers['X-Looma-Event'] === 'payment.succeeded'
  );
  assert.ok(paidWebhook, 'Expected signed outbound payment.succeeded webhook to Looma Commerce URL');
  assert.equal(
    verifyRawWebhookBodyHmacSha256(
      paidWebhook.body,
      paidWebhook.headers['X-Looma-Signature-256'],
      sharedWebhookSecret
    ),
    true
  );
  assert.equal(
    paidWebhook.headers['X-Webhook-Signature'],
    paidWebhook.headers['X-Looma-Signature-256']
  );
  assert.equal(
    verifyWebhookSignature({
      payloadJson: paidWebhook.body,
      signatureHeader: paidWebhook.headers['X-Looma-Signature'],
      secret: sharedWebhookSecret,
    }).valid,
    true
  );
  const paidPayload = JSON.parse(paidWebhook.body);
  assert.equal(paidPayload.event, 'payment.succeeded');
  assert.equal(paidPayload.data.reference, ref);
  assert.equal(paidPayload.data.status, 'paid');
  assert.equal(paidPayload.data.amount, 42500);
  assert.equal(paidPayload.data.currency, 'GHS');
  assert.ok(paidPayload.data.transactionId);
  assert.deepEqual(paidPayload.data.metadata, { orderId: 'ord_test_777', channel: 'looma-commerce' });

  // 7. Verify after payment -> paid
  const afterVerify = platform.verifyGatewayPayment(businessId, ref);
  assert.ok(afterVerify);
  assert.equal(afterVerify.status, 'paid');
  assert.equal(afterVerify.paid, true);
  assert.equal(afterVerify.amount, 42500);
  assert.equal(afterVerify.currency, 'GHS');
  assert.equal(afterVerify.transactionId, paidPayload.data.transactionId);

  // Tenant isolation check: another merchant cannot verify or refund
  assert.equal(platform.verifyGatewayPayment('biz_other_merchant', ref), null);
  assert.throws(
    () => platform.refundGatewayPayment({ businessId: 'biz_other_merchant', reference: ref }),
    /not found/i
  );

  // 8. Seller-issued refund via POST /api/payments/refund handler logic
  capturedWebhooks.length = 0;
  const refundResult = platform.refundGatewayPayment({
    businessId,
    reference: ref,
    reason: 'Buyer cancelled order before dispatch',
  });
  assert.equal(refundResult.status, 'refunded');
  assert.equal(refundResult.reference, ref);
  assert.equal(refundResult.amount, 42500);
  assert.ok(refundResult.refundTransactionId);

  await new Promise((r) => setTimeout(r, 20));
  const refundWebhook = capturedWebhooks.find(
    (w) => w.url === loomaWebhookUrl && w.headers['X-Looma-Event'] === 'payment.refunded'
  );
  assert.ok(refundWebhook, 'Expected signed outbound payment.refunded webhook');
  assert.equal(
    verifyRawWebhookBodyHmacSha256(
      refundWebhook.body,
      refundWebhook.headers['X-Looma-Signature-256'],
      sharedWebhookSecret
    ),
    true
  );

  // Verify after refund -> refunded & duplicate refund rejected
  const afterRefundVerify = platform.verifyGatewayPayment(businessId, ref);
  assert.ok(afterRefundVerify);
  assert.equal(afterRefundVerify.status, 'refunded');
  assert.equal(afterRefundVerify.refunded, true);
  assert.equal(afterRefundVerify.refundTransactionId, refundResult.refundTransactionId);

  assert.throws(
    () => platform.refundGatewayPayment({ businessId, reference: ref }),
    /already been refunded/i
  );

  // Double-entry ledger trial balance invariant must remain intact
  const ledgerCheck = platform.ledger.verifyLedgerIntegrity();
  assert.equal(ledgerCheck.valid, true);
});
