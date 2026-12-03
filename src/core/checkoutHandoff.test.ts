import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import {
  formatCheckoutAddressLine,
  resolveHostedCheckoutCustomerMode,
  validateAndNormalizeCheckoutHandoff,
} from './checkoutHandoff';
import { createLoomaPayApp } from '../app';
import { loomaPayPlatform } from './platform';

test('validateAndNormalizeCheckoutHandoff enforces full pass-through and skipCustomerForm for looma_commerce', () => {
  const normalized = validateAndNormalizeCheckoutHandoff({
    checkoutSource: 'looma_commerce',
    skipCustomerForm: false, // must be forced true for looma_commerce
    checkoutCustomerFields: ['FULL_NAME', 'EMAIL'], // must be forced [] for looma_commerce
    customerName: 'Abena Mensah',
    customerEmail: 'Abena.Mensah@StoreBuyer.test',
    customerPhone: '+233241112233',
    shippingAddress: {
      name: 'Abena Mensah',
      phone: '+233241112233',
      address: '14 Independence Ave',
      city: 'Accra',
      state: 'Greater Accra',
      postalCode: 'GA-102-3344',
      country: 'Ghana',
      countryCode: 'gh',
    },
    billingAddress: {
      address: '14 Independence Ave',
      city: 'Accra',
      country: 'Ghana',
    },
    note: 'Call upon arrival',
    lineItems: [
      {
        productId: 'prod_kente_01',
        name: 'Handwoven Stole',
        quantity: 2,
        unitAmountMinor: 12000,
        totalAmountMinor: 24000,
      },
    ],
    shippingMinor: 2500,
    discountMinor: 1500,
    customerIdentity: {
      model: 'looma_account',
      loomaUserId: 'usr_looma_901',
      customerId: 'cust_comm_44',
      businessProfileId: 'biz_store_77',
    },
  });

  assert.equal(normalized.checkoutSource, 'looma_commerce');
  assert.equal(normalized.skipCustomerForm, true);
  assert.deepEqual(normalized.checkoutCustomerFields, []);
  assert.equal(normalized.customerName, 'Abena Mensah');
  assert.equal(normalized.customerEmail, 'abena.mensah@storebuyer.test');
  assert.equal(normalized.customerPhone, '+233241112233');
  assert.equal(normalized.shippingAddress?.countryCode, 'GH');
  assert.equal(normalized.billingAddress?.city, 'Accra');
  assert.equal(normalized.note, 'Call upon arrival');
  assert.equal(normalized.shippingMinor, 2500n);
  assert.equal(normalized.discountMinor, 1500n);
  assert.equal(normalized.lineItems?.length, 1);
  assert.equal(normalized.lineItems?.[0].productId, 'prod_kente_01');
  assert.equal(normalized.lineItems?.[0].unitAmountMinor, '12000');
  assert.equal(normalized.lineItems?.[0].totalAmountMinor, '24000');
  assert.deepEqual(normalized.customerIdentity, {
    model: 'looma_account',
    loomaUserId: 'usr_looma_901',
    customerId: 'cust_comm_44',
    businessProfileId: 'biz_store_77',
  });
});

test('validateAndNormalizeCheckoutHandoff accepts email when customerEmail is absent and fails closed on missing customer fields', () => {
  const fromEmailAlias = validateAndNormalizeCheckoutHandoff({
    checkoutSource: 'looma_commerce',
    customerName: 'Kojo Owusu',
    email: 'kojo.owusu@storebuyer.test',
    customerIdentity: {
      model: 'guest_checkout',
      loomaUserId: null,
      customerId: 'cust_guest_19',
      businessProfileId: 'biz_store_77',
    },
  });
  assert.equal(fromEmailAlias.customerEmail, 'kojo.owusu@storebuyer.test');
  assert.equal(fromEmailAlias.customerIdentity.model, 'guest_checkout');
  assert.equal(fromEmailAlias.customerIdentity.customerId, 'cust_guest_19');

  assert.throws(
    () =>
      validateAndNormalizeCheckoutHandoff({
        checkoutSource: 'looma_commerce',
        customerEmail: 'missing.name@storebuyer.test',
      }),
    /Missing required customer field \(customerName\)/
  );

  assert.throws(
    () =>
      validateAndNormalizeCheckoutHandoff({
        checkoutSource: 'looma_commerce',
        customerName: 'Only Name',
      }),
    /Missing required customer field \(customerEmail\)/
  );

  assert.throws(
    () =>
      validateAndNormalizeCheckoutHandoff({
        checkoutSource: 'external_checkout',
        skipCustomerForm: true,
      }),
    /Missing required customer fields \(customerName, customerEmail\)/
  );

  assert.throws(
    () =>
      validateAndNormalizeCheckoutHandoff({
        checkoutSource: 'looma_commerce',
        customerName: 'Account User',
        customerEmail: 'acct@storebuyer.test',
        customerIdentity: {
          model: 'looma_account',
          loomaUserId: null,
        },
      }),
    /loomaUserId is required/
  );
});

test('validateAndNormalizeCheckoutHandoff supports external_checkout merchant-scoped fields without requiring a Looma account', () => {
  const external = validateAndNormalizeCheckoutHandoff({
    checkoutSource: 'external_checkout',
    checkoutCustomerFields: ['FULL_NAME', 'EMAIL', 'PHONE'],
  });
  assert.equal(external.checkoutSource, 'external_checkout');
  assert.equal(external.skipCustomerForm, false);
  assert.deepEqual(external.checkoutCustomerFields, ['FULL_NAME', 'EMAIL', 'PHONE']);
  assert.deepEqual(external.customerIdentity, {
    model: 'guest_checkout',
    loomaUserId: null,
    customerId: null,
    businessProfileId: null,
  });
});

test('resolveHostedCheckoutCustomerMode suppresses duplicate form for looma_commerce and fails closed if details are missing', () => {
  const validCommerce = resolveHostedCheckoutCustomerMode({
    checkoutSource: 'looma_commerce',
    skipCustomerForm: true,
    customerName: 'Efua Asante',
    customerEmail: 'efua@storebuyer.test',
    checkoutCustomerFields: ['FULL_NAME', 'EMAIL'],
  });
  assert.equal(validCommerce.isSkipCustomerForm, true);
  assert.equal(validCommerce.missingRequiredCustomerError, null);
  assert.deepEqual(validCommerce.renderedCustomerFields, []);

  const missingCommerce = resolveHostedCheckoutCustomerMode({
    checkoutSource: 'looma_commerce',
    skipCustomerForm: true,
    customerName: 'Efua Asante',
  });
  assert.equal(missingCommerce.isSkipCustomerForm, true);
  assert.match(missingCommerce.missingRequiredCustomerError || '', /customerEmail/);
  assert.deepEqual(missingCommerce.renderedCustomerFields, []);

  const external = resolveHostedCheckoutCustomerMode({
    checkoutSource: 'external_checkout',
    skipCustomerForm: false,
    checkoutCustomerFields: ['FULL_NAME', 'EMAIL', 'PHONE'],
  });
  assert.equal(external.isSkipCustomerForm, false);
  assert.equal(external.missingRequiredCustomerError, null);
  assert.deepEqual(external.renderedCustomerFields, ['FULL_NAME', 'EMAIL', 'PHONE']);

  assert.equal(
    formatCheckoutAddressLine({
      address: '22 Oxford St',
      city: 'Accra',
      state: 'Greater Accra',
      postalCode: 'GA-010',
      country: 'Ghana',
    }),
    '22 Oxford St, Accra, Greater Accra, GA-010, Ghana'
  );
});

test('HTTP integration: unified payment engine handles looma_commerce (no duplicate form, fail-closed, webhooks) and external_checkout', async () => {
  const preTestSnapshot = loomaPayPlatform.exportState();
  const capturedWebhooks: Array<{ event: string; payload: any }> = [];

  loomaPayPlatform.setWebhookTransport(async ({ body }) => {
    const parsed = JSON.parse(body);
    capturedWebhooks.push({ event: parsed.event, payload: parsed });
    return { status: 200, ok: true };
  });

  const app = createLoomaPayApp({ autoPersist: false });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const suffix = crypto.randomBytes(4).toString('hex');
    const bizReg = loomaPayPlatform.registerAccount({
      accountType: 'BUSINESS',
      fullName: 'Merchant Owner',
      email: `merchant.${suffix}@unified.test`,
      password: 'StrongPassword123!',
      defaultCurrency: 'GHS',
      businessName: `Unified Commerce Merchant ${suffix}`,
      industry: 'Retail & Commerce',
      annualRevenue: '$100,000–$499,999',
      employeeCount: '6–10',
    });
    const snap = loomaPayPlatform.runAsUser(bizReg.user.id, () =>
      loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: true })
    );
    const businessId = snap.businesses[0].id;
    const keyPair = loomaPayPlatform.runAsUser(bizReg.user.id, () =>
      loomaPayPlatform.createBusinessApiKeyPair({
        businessId,
        label: 'Unified Test Secret Key',
      })
    );
    loomaPayPlatform.runAsUser(bizReg.user.id, () =>
      loomaPayPlatform.createBusinessWebhookEndpoint({
        businessId,
        url: 'https://hooks.unified-merchant.test/looma-pay',
        signingSecret: `whsec_unified_${suffix}`,
      })
    );

    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${keyPair.secretKeyOnce}`,
    };

    // 1. Fail-closed HTTP 400 when looma_commerce omits customerName or customerEmail
    const missingNameRes = await fetch(`${baseUrl}/api/payments/initialize`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        amount: 25000,
        currency: 'GHS',
        checkoutSource: 'looma_commerce',
        customerEmail: 'buyer.only.email@commerce.test',
      }),
    });
    assert.equal(missingNameRes.status, 400);
    const missingNameJson = (await missingNameRes.json()) as { error: string };
    assert.match(missingNameJson.error, /customerName/);

    const missingEmailRes = await fetch(`${baseUrl}/api/payments/initialize`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        amount: 25000,
        currency: 'GHS',
        checkoutSource: 'looma_commerce',
        customerName: 'Buyer Without Email',
      }),
    });
    assert.equal(missingEmailRes.status, 400);
    const missingEmailJson = (await missingEmailRes.json()) as { error: string };
    assert.match(missingEmailJson.error, /customerEmail/);

    const skipFormMissingBothRes = await fetch(`${baseUrl}/api/payments/initialize`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        amount: 15000,
        currency: 'GHS',
        checkoutSource: 'external_checkout',
        skipCustomerForm: true,
      }),
    });
    assert.equal(skipFormMissingBothRes.status, 400);
    const skipFormMissingJson = (await skipFormMissingBothRes.json()) as { error: string };
    assert.match(skipFormMissingJson.error, /customerName.*customerEmail/);

    // 2. Full looma_commerce handoff -> GET /v1/public/checkout/:id -> POST /complete (without re-sending customer inputs) -> verify -> refund
    const commerceRef = `COMM-ORD-${suffix}`;
    const initCommerceRes = await fetch(`${baseUrl}/api/payments/initialize`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        amount: 25000,
        currency: 'GHS',
        reference: commerceRef,
        description: 'Order #4821',
        customerName: 'Nana Ama Adjei',
        customerEmail: 'nana.adjei@commerce.test',
        customerPhone: '+233245556677',
        shippingAddress: {
          name: 'Nana Ama Adjei',
          phone: '+233245556677',
          address: '8 Liberation Road',
          city: 'Accra',
          state: 'Greater Accra',
          postalCode: 'GA-055-1200',
          country: 'Ghana',
          countryCode: 'GH',
        },
        billingAddress: {
          address: '8 Liberation Road',
          city: 'Accra',
          country: 'Ghana',
        },
        note: 'Leave at reception desk',
        lineItems: [
          {
            productId: 'prod_linen_01',
            name: 'Linen Tunic',
            quantity: 2,
            unitAmountMinor: 12000,
            totalAmountMinor: 24000,
          },
        ],
        shippingMinor: 2000,
        discountMinor: 1000,
        checkoutSource: 'looma_commerce',
        skipCustomerForm: true,
        checkoutCustomerFields: [],
        customerIdentity: {
          model: 'looma_account',
          loomaUserId: 'usr_commerce_88',
          customerId: 'cust_commerce_88',
          businessProfileId: businessId,
        },
      }),
    });
    assert.equal(initCommerceRes.status, 201);
    const initCommerceJson = (await initCommerceRes.json()) as any;
    assert.equal(initCommerceJson.reference, commerceRef);
    assert.equal(initCommerceJson.checkoutSource, 'looma_commerce');
    assert.equal(initCommerceJson.skipCustomerForm, true);
    assert.deepEqual(initCommerceJson.checkoutCustomerFields, []);
    assert.equal(initCommerceJson.customerName, 'Nana Ama Adjei');
    assert.equal(initCommerceJson.customerEmail, 'nana.adjei@commerce.test');
    assert.equal(initCommerceJson.customerPhone, '+233245556677');
    assert.equal(initCommerceJson.shippingMinor, '2000');
    assert.equal(initCommerceJson.discountMinor, '1000');
    assert.equal(initCommerceJson.customerIdentity.model, 'looma_account');
    assert.equal(initCommerceJson.customerIdentity.loomaUserId, 'usr_commerce_88');

    // Public checkout endpoint exposes full persisted order + customer handoff with empty checkoutCustomerFields
    const publicCommerceRes = await fetch(`${baseUrl}/v1/public/checkout/${encodeURIComponent(commerceRef)}`);
    assert.equal(publicCommerceRes.status, 200);
    const publicCommerceJson = (await publicCommerceRes.json()) as any;
    assert.equal(publicCommerceJson.intent.checkoutSource, 'looma_commerce');
    assert.equal(publicCommerceJson.intent.skipCustomerForm, true);
    assert.deepEqual(publicCommerceJson.intent.checkoutCustomerFields, []);
    assert.equal(publicCommerceJson.intent.customerName, 'Nana Ama Adjei');
    assert.equal(publicCommerceJson.intent.customerEmail, 'nana.adjei@commerce.test');
    assert.equal(publicCommerceJson.intent.customerPhone, '+233245556677');
    assert.equal(publicCommerceJson.intent.shippingAddress.address, '8 Liberation Road');
    assert.equal(publicCommerceJson.intent.billingAddress.city, 'Accra');
    assert.equal(publicCommerceJson.intent.note, 'Leave at reception desk');
    assert.equal(publicCommerceJson.intent.shippingMinor, '2000');
    assert.equal(publicCommerceJson.intent.discountMinor, '1000');
    assert.equal(publicCommerceJson.intent.lineItems.length, 1);
    assert.equal(publicCommerceJson.intent.lineItems[0].unitAmountMinor, '12000');
    assert.equal(publicCommerceJson.intent.lineItems[0].totalAmountMinor, '24000');
    assert.equal(publicCommerceJson.intent.lineItems[0].productId, 'prod_linen_01');
    assert.deepEqual(publicCommerceJson.intent.customerIdentity, {
      model: 'looma_account',
      loomaUserId: 'usr_commerce_88',
      customerId: 'cust_commerce_88',
      businessProfileId: businessId,
    });

    // Complete checkout WITHOUT re-entering payerName or receiptEmail (pre-bound on server)
    const completeCommerceRes = await fetch(
      `${baseUrl}/v1/public/checkout/${encodeURIComponent(commerceRef)}/complete`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentMethod: 'MTN_MOMO_GH',
          payerIdentifier: '+233245556677',
        }),
      }
    );
    assert.equal(completeCommerceRes.status, 201);
    const completeCommerceJson = (await completeCommerceRes.json()) as any;
    assert.equal(completeCommerceJson.receipt.payerName, 'Nana Ama Adjei');
    assert.equal(completeCommerceJson.receipt.customerEmail, 'nana.adjei@commerce.test');
    assert.equal(completeCommerceJson.receipt.customerPhone, '+233245556677');
    assert.equal(completeCommerceJson.receipt.checkoutSource, 'looma_commerce');
    assert.equal(completeCommerceJson.receipt.customerIdentity.loomaUserId, 'usr_commerce_88');

    // Verify endpoint returns customer & identity metadata
    const verifyCommerceRes = await fetch(
      `${baseUrl}/api/payments/verify/${encodeURIComponent(commerceRef)}`,
      { headers: authHeaders }
    );
    assert.equal(verifyCommerceRes.status, 200);
    const verifyCommerceJson = (await verifyCommerceRes.json()) as any;
    assert.equal(verifyCommerceJson.paid, true);
    assert.equal(verifyCommerceJson.customerName, 'Nana Ama Adjei');
    assert.equal(verifyCommerceJson.customerEmail, 'nana.adjei@commerce.test');
    assert.equal(verifyCommerceJson.customerPhone, '+233245556677');
    assert.equal(verifyCommerceJson.checkoutSource, 'looma_commerce');
    assert.deepEqual(verifyCommerceJson.customerIdentity, {
      model: 'looma_account',
      loomaUserId: 'usr_commerce_88',
      customerId: 'cust_commerce_88',
      businessProfileId: businessId,
    });

    // Refund & verify payment.succeeded + payment.refunded webhook payloads
    const refundCommerceRes = await fetch(`${baseUrl}/api/payments/refund`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        reference: commerceRef,
        reason: 'Customer requested cancellation',
      }),
    });
    assert.equal(refundCommerceRes.status, 201);

    // Also test payment.failed webhook carries customer & identity fields
    const failedRef = `COMM-FAIL-${suffix}`;
    const initFailedRes = await fetch(`${baseUrl}/api/payments/initialize`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        amount: 9500,
        currency: 'GHS',
        reference: failedRef,
        customerName: 'Kwesi Arthur',
        email: 'kwesi.guest@commerce.test',
        customerPhone: '+233201234567',
        checkoutSource: 'looma_commerce',
        customerIdentity: {
          model: 'guest_checkout',
          loomaUserId: null,
          customerId: 'cust_guest_700',
          businessProfileId: businessId,
        },
      }),
    });
    assert.equal(initFailedRes.status, 201);
    loomaPayPlatform.confirmPaymentIntent({
      paymentIntentId: failedRef,
      paymentMethod: 'CARD_3DS',
      payerIdentifier: '5511000000001111',
      simulateOutcome: 'FAIL',
      useExternalClearing: true,
    });

    // Wait briefly for async webhook transport dispatch
    await new Promise((r) => setTimeout(r, 30));

    const succeededHook = capturedWebhooks.find(
      (w) => w.event === 'payment.succeeded' && w.payload.data.reference === commerceRef
    );
    assert.ok(succeededHook, 'Expected payment.succeeded webhook');
    assert.equal(succeededHook.payload.data.customerName, 'Nana Ama Adjei');
    assert.equal(succeededHook.payload.data.customerEmail, 'nana.adjei@commerce.test');
    assert.equal(succeededHook.payload.data.customerPhone, '+233245556677');
    assert.equal(succeededHook.payload.data.checkoutSource, 'looma_commerce');
    assert.equal(succeededHook.payload.data.customerIdentity.loomaUserId, 'usr_commerce_88');

    const refundedHook = capturedWebhooks.find(
      (w) => w.event === 'payment.refunded' && w.payload.data.reference === commerceRef
    );
    assert.ok(refundedHook, 'Expected payment.refunded webhook');
    assert.equal(refundedHook.payload.data.customerName, 'Nana Ama Adjei');
    assert.equal(refundedHook.payload.data.customerEmail, 'nana.adjei@commerce.test');
    assert.equal(refundedHook.payload.data.customerPhone, '+233245556677');
    assert.equal(refundedHook.payload.data.checkoutSource, 'looma_commerce');
    assert.equal(refundedHook.payload.data.customerIdentity.loomaUserId, 'usr_commerce_88');

    const failedHook = capturedWebhooks.find(
      (w) => w.event === 'payment.failed' && w.payload.data.reference === failedRef
    );
    assert.ok(failedHook, 'Expected payment.failed webhook');
    assert.equal(failedHook.payload.data.customerName, 'Kwesi Arthur');
    assert.equal(failedHook.payload.data.customerEmail, 'kwesi.guest@commerce.test');
    assert.equal(failedHook.payload.data.customerPhone, '+233201234567');
    assert.equal(failedHook.payload.data.checkoutSource, 'looma_commerce');
    assert.equal(failedHook.payload.data.customerIdentity.model, 'guest_checkout');
    assert.equal(failedHook.payload.data.customerIdentity.customerId, 'cust_guest_700');

    // 3. External checkout on the exact same payment engine (merchant-scoped guest capture, no Looma account required)
    const extRef = `EXT-ORD-${suffix}`;
    const initExtRes = await fetch(`${baseUrl}/api/payments/initialize`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        amount: 18000,
        currency: 'GHS',
        reference: extRef,
        description: 'External Merchant Invoice',
        checkoutSource: 'external_checkout',
        checkoutCustomerFields: ['FULL_NAME', 'EMAIL', 'PHONE'],
      }),
    });
    assert.equal(initExtRes.status, 201);
    const initExtJson = (await initExtRes.json()) as any;
    assert.equal(initExtJson.checkoutSource, 'external_checkout');
    assert.equal(initExtJson.skipCustomerForm, false);
    assert.deepEqual(initExtJson.checkoutCustomerFields, ['FULL_NAME', 'EMAIL', 'PHONE']);
    assert.equal(initExtJson.customerIdentity.model, 'guest_checkout');
    assert.equal(initExtJson.customerIdentity.loomaUserId, null);

    const publicExtRes = await fetch(`${baseUrl}/v1/public/checkout/${encodeURIComponent(extRef)}`);
    assert.equal(publicExtRes.status, 200);
    const publicExtJson = (await publicExtRes.json()) as any;
    assert.equal(publicExtJson.intent.checkoutSource, 'external_checkout');
    assert.equal(publicExtJson.intent.skipCustomerForm, false);
    assert.deepEqual(publicExtJson.intent.checkoutCustomerFields, ['FULL_NAME', 'EMAIL', 'PHONE']);

    // External checkout enforces requested customer fields (missing PHONE fails closed with HTTP 400)
    const incompleteExtRes = await fetch(
      `${baseUrl}/v1/public/checkout/${encodeURIComponent(extRef)}/complete`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payerName: 'External Buyer',
          receiptEmail: 'external.buyer@merchant.test',
          paymentMethod: 'MTN_MOMO_GH',
          payerIdentifier: '+233249998877',
        }),
      }
    );
    assert.equal(incompleteExtRes.status, 400);

    // Complete external checkout with merchant-scoped customer fields (no Looma account)
    const completeExtRes = await fetch(
      `${baseUrl}/v1/public/checkout/${encodeURIComponent(extRef)}/complete`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payerName: 'External Buyer',
          receiptEmail: 'external.buyer@merchant.test',
          customerPhone: '+233249998877',
          paymentMethod: 'MTN_MOMO_GH',
          payerIdentifier: '+233249998877',
        }),
      }
    );
    assert.equal(completeExtRes.status, 201);
    const completeExtJson = (await completeExtRes.json()) as any;
    assert.equal(completeExtJson.receipt.payerName, 'External Buyer');
    assert.equal(completeExtJson.receipt.customerEmail, 'external.buyer@merchant.test');
    assert.equal(completeExtJson.receipt.customerPhone, '+233249998877');
    assert.equal(completeExtJson.receipt.checkoutSource, 'external_checkout');
    assert.equal(completeExtJson.receipt.customerIdentity.model, 'guest_checkout');
    assert.equal(completeExtJson.receipt.customerIdentity.loomaUserId, null);

    const verifyExtRes = await fetch(
      `${baseUrl}/api/payments/verify/${encodeURIComponent(extRef)}`,
      { headers: authHeaders }
    );
    assert.equal(verifyExtRes.status, 200);
    const verifyExtJson = (await verifyExtRes.json()) as any;
    assert.equal(verifyExtJson.paid, true);
    assert.equal(verifyExtJson.customerName, 'External Buyer');
    assert.equal(verifyExtJson.customerEmail, 'external.buyer@merchant.test');
    assert.equal(verifyExtJson.customerPhone, '+233249998877');
    assert.equal(verifyExtJson.checkoutSource, 'external_checkout');
    assert.equal(verifyExtJson.customerIdentity.model, 'guest_checkout');
    assert.equal(verifyExtJson.customerIdentity.loomaUserId, null);

    await new Promise((r) => setTimeout(r, 30));
    const extHook = capturedWebhooks.find(
      (w) => w.event === 'payment.succeeded' && w.payload.data.reference === extRef
    );
    assert.ok(extHook, 'Expected external_checkout payment.succeeded webhook');
    assert.equal(extHook.payload.data.customerName, 'External Buyer');
    assert.equal(extHook.payload.data.customerEmail, 'external.buyer@merchant.test');
    assert.equal(extHook.payload.data.customerPhone, '+233249998877');
    assert.equal(extHook.payload.data.checkoutSource, 'external_checkout');
    assert.equal(extHook.payload.data.customerIdentity.model, 'guest_checkout');
    assert.equal(extHook.payload.data.customerIdentity.loomaUserId, null);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    loomaPayPlatform.hydrateState(preTestSnapshot);
  }
});
