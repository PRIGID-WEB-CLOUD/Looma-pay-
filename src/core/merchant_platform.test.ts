import test from 'node:test';
import assert from 'node:assert/strict';
import { LoomaPayPlatformService } from './platform';

test('BRANDING: Custom logo validation, Powered By, and Support Contact propagate to public Checkout & Payment Links', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_kwame_mensah_01'); // Owner of biz_accra_roasters_01
  const bizId = 'biz_accra_roasters_01';

  // Reject XSS logo protocols / SVG data URIs
  assert.throws(
    () =>
      service.updateBusinessSettings({
        businessId: bizId,
        customLogoUrl: 'javascript:alert(1)',
      }),
    /must use https:\/\//i
  );

  assert.throws(
    () =>
      service.updateBusinessSettings({
        businessId: bizId,
        customLogoUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      }),
    /https:\/\/ logo url|png, jpeg/i
  );

  // Reject invalid support email
  assert.throws(
    () =>
      service.updateBusinessSettings({
        businessId: bizId,
        contactEmail: 'not-an-email',
      }),
    /support contact email/i
  );

  // Accept safe PNG data URI + custom Powered By + phone + email
  const pngLogo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const updated = service.updateBusinessSettings({
    businessId: bizId,
    checkoutBrandName: 'Roasters Direct',
    customLogoUrl: pngLogo,
    showPoweredBy: true,
    poweredByLabel: 'Accra Roasters Pay',
    contactPhone: '+233 24 555 0199',
    contactEmail: 'support@accraroasters.com',
  });

  assert.equal(updated.customLogoUrl, pngLogo);
  assert.equal(updated.showPoweredBy, true);
  assert.equal(updated.poweredByLabel, 'Accra Roasters Pay');
  assert.equal(updated.contactPhone, '+233 24 555 0199');
  assert.equal(updated.contactEmail, 'support@accraroasters.com');

  // Verify public checkout projection inherits branding & contact
  const intent = service.createPaymentIntent({
    merchantBusinessId: bizId,
    currency: 'GHS',
    amountMinor: 12000n,
    description: 'Branded Coffee Order',
  });
  const pubCheckout = service.getPublicPaymentIntentById(intent.id);
  assert.ok(pubCheckout);
  assert.equal(pubCheckout.customLogoUrl, pngLogo);
  assert.equal(pubCheckout.showPoweredBy, true);
  assert.equal(pubCheckout.poweredByLabel, 'Accra Roasters Pay');
  assert.equal(pubCheckout.contactPhone, '+233 24 555 0199');
  assert.equal(pubCheckout.contactEmail, 'support@accraroasters.com');

  // Verify public payment link projection inherits branding & contact
  const bizAcc = service
    .getFullPlatformSnapshot({ scopeForUser: true })
    .accounts.find((a) => a.ownerType === 'BUSINESS' && a.currency === 'GHS');
  assert.ok(bizAcc);
  const link = service.createPaymentLink({
    ownerType: 'BUSINESS',
    destinationAccountId: bizAcc.id,
    title: 'Roastery Gift Card',
    description: 'Redeemable online',
    currency: 'GHS',
    amountMinor: 5000n,
  });
  const pubLink = service.getPublicPaymentLinkBySlug(link.urlSlug);
  assert.ok(pubLink);
  assert.equal(pubLink.customLogoUrl, pngLogo);
  assert.equal(pubLink.poweredByLabel, 'Accra Roasters Pay');
  assert.equal(pubLink.contactPhone, '+233 24 555 0199');
  assert.equal(pubLink.contactEmail, 'support@accraroasters.com');
});

test('API KEYS: Business Owner generates, rotates, revokes, and authenticates Publishable/Secret/Encrypted key bundles without exposing raw secrets in snapshots', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_kwame_mensah_01');
  const bizId = 'biz_accra_roasters_01';

  const created = service.createBusinessApiKeyPair({
    businessId: bizId,
    label: 'Partner Storefront SDK',
    scopes: ['checkout:write', 'products:read'],
  });

  assert.ok(created.publishableKey.startsWith('lp_pub_test_'));
  assert.ok(created.secretKeyOnce.startsWith('lp_sec_test_'));
  assert.ok(created.encryptedKeyOnce.startsWith('lp_enc_test_'));
  assert.equal(created.record.status, 'ACTIVE');

  // Snapshot MUST mask secret and encrypted keys and never expose raw secretKeyOnce / encryptedKeyOnce
  const snap = service.getFullPlatformSnapshot({ scopeForUser: true });
  const serialized = JSON.stringify(snap.apiKeys);
  assert.equal(serialized.includes(created.secretKeyOnce), false);
  assert.equal(serialized.includes(created.encryptedKeyOnce), false);

  // Authenticate Publishable vs Secret keys
  assert.ok(service.authenticateThirdPartyApiKey(created.publishableKey, 'PUBLISHABLE_OR_SECRET'));
  assert.equal(service.authenticateThirdPartyApiKey(created.publishableKey, 'SECRET'), null);
  assert.ok(service.authenticateThirdPartyApiKey(created.secretKeyOnce, 'SECRET'));

  // Rotate invalidates old secret/publishable keys and issues fresh triple
  const rotated = service.rotateBusinessApiKeyPair({
    businessId: bizId,
    keyId: created.record.id,
  });
  assert.notEqual(rotated.secretKeyOnce, created.secretKeyOnce);
  assert.notEqual(rotated.publishableKey, created.publishableKey);
  assert.equal(service.authenticateThirdPartyApiKey(created.secretKeyOnce, 'SECRET'), null);
  assert.ok(service.authenticateThirdPartyApiKey(rotated.secretKeyOnce, 'SECRET'));

  // Revoke immediately blocks authentication
  service.revokeBusinessApiKey({ businessId: bizId, keyId: created.record.id });
  assert.equal(service.authenticateThirdPartyApiKey(rotated.secretKeyOnce, 'SECRET'), null);
  assert.equal(service.authenticateThirdPartyApiKey(rotated.publishableKey, 'PUBLISHABLE_OR_SECRET'), null);
});

test('SUBSCRIPTIONS & PRODUCTS: Merchant manages products/IDs and third-party developers read products and create server-priced checkouts', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_kwame_mensah_01');
  const bizId = 'biz_accra_roasters_01';

  const keyBundle = service.createBusinessApiKeyPair({
    businessId: bizId,
    label: 'Third-Party SaaS Billing',
    scopes: ['checkout:write', 'products:read'],
  });

  const prod = service.createMerchantProduct({
    businessId: bizId,
    productId: 'prod_roast_club_vip',
    name: 'Roast Club VIP',
    description: 'Monthly 2kg reserve espresso beans + priority dispatch',
    billingType: 'RECURRING',
    billingInterval: 'MONTHLY',
    currency: 'GHS',
    unitAmountMinor: 29900n,
  });
  assert.equal(prod.id, 'prod_roast_club_vip');
  assert.equal(prod.formattedPrice, 'GH₵299.00');

  // Duplicate product ID is rejected
  assert.throws(
    () =>
      service.createMerchantProduct({
        businessId: bizId,
        productId: 'prod_roast_club_vip',
        name: 'Duplicate',
        description: 'Should fail',
        billingType: 'ONE_TIME',
        currency: 'GHS',
        unitAmountMinor: 1000n,
      }),
    /already in use/i
  );

  // Third-party developer fetches product using Publishable key
  const pubAuth = service.authenticateThirdPartyApiKey(keyBundle.publishableKey, 'PUBLISHABLE_OR_SECRET');
  assert.ok(pubAuth);
  const fetched = service.getPublicProductById('prod_roast_club_vip', pubAuth!.businessId);
  assert.ok(fetched);
  assert.equal(fetched!.unitAmountMinor, '29900');

  // Third-party developer creates server-priced checkout session using Secret key
  const secAuth = service.authenticateThirdPartyApiKey(keyBundle.secretKeyOnce, 'SECRET');
  assert.ok(secAuth);
  const devSession = service.createDeveloperProductCheckout({
    businessId: secAuth!.businessId,
    productId: 'prod_roast_club_vip',
    customerEmail: 'partner-customer@example.com',
  });
  assert.equal(devSession.productId, 'prod_roast_club_vip');
  assert.equal(devSession.amountMinor, '29900');
  assert.equal(devSession.currency, 'GHS');
  assert.equal(devSession.checkoutMode, 'FIXED_AMOUNT');
  assert.ok(devSession.transactionReference && devSession.transactionReference.length >= 6);

  // Paused product blocks third-party checkout creation
  service.updateMerchantProduct({
    businessId: bizId,
    productId: 'prod_roast_club_vip',
    active: false,
  });
  assert.throws(
    () =>
      service.createDeveloperProductCheckout({
        businessId: secAuth!.businessId,
        productId: 'prod_roast_club_vip',
      }),
    /paused/i
  );

  // Cleanup delete works
  service.deleteMerchantProduct({ businessId: bizId, productId: 'prod_roast_club_vip' });
  assert.equal(service.getPublicProductById('prod_roast_club_vip', bizId), null);
});

test('CHECKOUT INTEGRATION: Validates successUrl/cancelUrl return links and supports developer checkout-form creation & status lookup', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_kwame_mensah_01');
  const bizId = 'biz_accra_roasters_01';

  // Reject unsafe return URLs
  assert.throws(
    () =>
      service.createPaymentIntent({
        merchantBusinessId: bizId,
        currency: 'GHS',
        amountMinor: 5000n,
        description: 'Unsafe Return Test',
        successUrl: 'javascript:alert(1)',
      }),
    /https:\/\//i
  );

  // Accept valid https:// and localhost return URLs
  const form = service.createPaymentIntent({
    merchantBusinessId: bizId,
    currency: 'GHS',
    amountMinor: 15000n,
    description: 'Storefront Order #99',
    successUrl: 'https://accraroasters.com/orders/thank-you',
    cancelUrl: 'http://localhost:3000/cart',
  });
  assert.equal(form.successUrl, 'https://accraroasters.com/orders/thank-you');
  assert.equal(form.cancelUrl, 'http://localhost:3000/cart');

  const pub = service.getPublicPaymentIntentById(form.id);
  assert.ok(pub);
  assert.equal(pub.successUrl, 'https://accraroasters.com/orders/thank-you');
  assert.equal(pub.cancelUrl, 'http://localhost:3000/cart');

  // Developer API checkout-form creation with custom amount + lookup
  const devForm = service.createDeveloperCheckoutForm({
    businessId: bizId,
    currency: 'USD',
    amountMinor: 4900n,
    description: 'API Checkout Form Order',
    customerEmail: 'buyer@store.com',
    successUrl: 'https://store.example.com/paid',
  });
  assert.equal(devForm.currency, 'USD');
  assert.equal(devForm.amountMinor, '4900');
  assert.equal(devForm.successUrl, 'https://store.example.com/paid');

  const lookedUp = service.getDeveloperCheckoutForm(bizId, devForm.id);
  assert.ok(lookedUp);
  assert.equal(lookedUp.id, devForm.id);
  assert.equal(service.getDeveloperCheckoutForm('other_biz', devForm.id), null);
});

test('CHECKOUT INTEGRATION HUB: Default redirect URLs inherit cleanly and business webhooks sign, deliver, rotate, and isolate per merchant', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_kwame_mensah_01');
  const bizId = 'biz_accra_roasters_01';

  // Update merchant default redirect URLs
  const updatedBiz = service.updateBusinessSettings({
    businessId: bizId,
    defaultSuccessUrl: 'https://shop.accraroasters.gh/success',
    defaultCancelUrl: 'https://shop.accraroasters.gh/cancelled',
  });
  assert.equal(updatedBiz.defaultSuccessUrl, 'https://shop.accraroasters.gh/success');
  assert.equal(updatedBiz.defaultCancelUrl, 'https://shop.accraroasters.gh/cancelled');

  // New session omits redirect URLs -> inherits merchant defaults
  const inherited = service.createPaymentIntent({
    merchantBusinessId: bizId,
    currency: 'GHS',
    amountMinor: 9000n,
    description: 'Inherited Redirect Test',
  });
  assert.equal(inherited.successUrl, 'https://shop.accraroasters.gh/success');
  assert.equal(inherited.cancelUrl, 'https://shop.accraroasters.gh/cancelled');

  // Business webhook creation + scoped snapshot + test delivery + rotate + delete
  const createdWh = service.createBusinessWebhookEndpoint({
    businessId: bizId,
    url: 'https://shop.accraroasters.gh/webhooks/looma',
    subscribedEvents: ['payment.succeeded', 'checkout.expired'],
  });
  assert.ok(createdWh.signingSecretOnce.startsWith('whsec_looma_'));
  assert.equal(createdWh.endpoint.businessId, bizId);

  const testDelivery = service.sendBusinessTestWebhook({
    businessId: bizId,
    endpointId: createdWh.endpoint.id,
    eventType: 'checkout.expired',
  });
  assert.equal(testDelivery.deliveryStatus, 'DELIVERED');
  assert.equal(testDelivery.eventType, 'checkout.expired');

  const scopedSnap = service.getFullPlatformSnapshot({ scopeForUser: true });
  assert.ok(scopedSnap.webhookEndpoints.some((ep) => ep.id === createdWh.endpoint.id));
  assert.ok(scopedSnap.webhookDeliveries.some((d) => d.id === testDelivery.id));

  const rotated = service.rotateBusinessWebhookSecret({
    businessId: bizId,
    endpointId: createdWh.endpoint.id,
  });
  assert.notEqual(rotated.signingSecretOnce, createdWh.signingSecretOnce);

  service.deleteBusinessWebhookEndpoint({ businessId: bizId, endpointId: createdWh.endpoint.id });
  const snapAfterDelete = service.getFullPlatformSnapshot({ scopeForUser: true });
  assert.equal(snapAfterDelete.webhookEndpoints.some((ep) => ep.id === createdWh.endpoint.id), false);
});

test('CHECKOUT SESSION LIFECYCLE: Supports customer phone, dynamic amount bounds, custom order reference, and expiration enforcement', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_kwame_mensah_01');
  const bizId = 'biz_accra_roasters_01';

  // Dynamic amount with min/max bounds, customer phone, order reference, and custom expiration
  const dynSession = service.createPaymentIntent({
    merchantBusinessId: bizId,
    checkoutMode: 'CUSTOMER_ENTERS_AMOUNT',
    currency: 'GHS',
    minAmountMinor: 2000n,
    maxAmountMinor: 50000n,
    orderReference: 'ORD-DYN-771',
    description: 'Flexible Coffee Catering Deposit',
    customerName: 'Kojo Antwi',
    customerEmail: 'kojo@events.gh',
    customerPhone: '+233 20 555 0199',
    expiresInMinutes: 30,
  });

  assert.equal(dynSession.checkoutMode, 'CUSTOMER_ENTERS_AMOUNT');
  assert.equal(dynSession.orderReference, 'ORD-DYN-771');
  assert.equal(dynSession.customerPhone, '+233 20 555 0199');
  assert.equal(dynSession.status, 'REQUIRES_ACTION');

  const pubDyn = service.getPublicPaymentIntentById(dynSession.id);
  assert.ok(pubDyn);
  assert.equal(pubDyn.customerPhone, '+233 20 555 0199');
  assert.equal(pubDyn.customerEmail, 'kojo@events.gh');
  assert.ok(pubDyn.expiresAt);

  // Reject below minimum dynamic amount
  assert.throws(
    () =>
      service.confirmPaymentIntent({
        paymentIntentId: dynSession.id,
        paymentMethod: 'MTN_MOMO_GH',
        payerIdentifier: '+233 20 555 0199',
        customerAmountMinor: 1000n,
      }),
    /minimum/i
  );

  // Manual expiration transitions open session to EXPIRED, emits checkout.expired webhook, and blocks payment
  const expSession = service.createPaymentIntent({
    merchantBusinessId: bizId,
    currency: 'GHS',
    amountMinor: 12000n,
    orderReference: 'ORD-EXP-990',
    description: 'Expiring Roast Order',
    expiresInMinutes: 15,
  });
  const expired = service.expirePaymentIntent(expSession.id);
  assert.equal(expired.status, 'EXPIRED');

  const pubExpired = service.getPublicPaymentIntentById(expSession.id);
  assert.equal(pubExpired?.status, 'EXPIRED');

  assert.throws(
    () =>
      service.confirmPaymentIntent({
        paymentIntentId: expSession.id,
        paymentMethod: 'MTN_MOMO_GH',
        payerIdentifier: '+233 24 000 0000',
      }),
    /expired/i
  );

  const snapAfterExpire = service.getFullPlatformSnapshot({ scopeForUser: true });
  assert.ok(snapAfterExpire.webhookDeliveries.some((d) => d.eventType === 'checkout.expired'));
});

test('SUPPORTED PAYMENT METHODS & EXTERNAL API CHECKOUT: Merchant configures allowed rails and external backend creates, inspects, and settles checkout session via API', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_kwame_mensah_01');
  const bizId = 'biz_accra_roasters_01';

  // Reject empty supportedPaymentMethods array
  assert.throws(
    () =>
      service.updateBusinessSettings({
        businessId: bizId,
        supportedPaymentMethods: [],
      }),
    /at least one supported payment method/i
  );

  // Configure merchant to accept only MTN_MOMO_GH and CARD_3DS, plus 240m default session expiration
  const updatedBiz = service.updateBusinessSettings({
    businessId: bizId,
    defaultExpiresInMinutes: 240,
    supportedPaymentMethods: ['MTN_MOMO_GH', 'CARD_3DS'],
  });
  assert.equal(updatedBiz.defaultExpiresInMinutes, 240);
  assert.deepEqual(updatedBiz.supportedPaymentMethods, ['MTN_MOMO_GH', 'CARD_3DS']);

  // External merchant backend authenticates with Secret Key and creates a dynamic order checkout session
  const apiKeyPair = service.createBusinessApiKeyPair({
    businessId: bizId,
    label: 'External Storefront Backend',
    scopes: ['checkout:write'],
  });
  const auth = service.authenticateThirdPartyApiKey(apiKeyPair.secretKeyOnce, 'SECRET');
  assert.ok(auth);
  assert.equal(auth!.businessId, bizId);

  const session = service.createDeveloperCheckoutForm({
    businessId: auth!.businessId,
    currency: 'GHS',
    amountMinor: 34500n,
    orderReference: 'ORD-EXT-2026-8801',
    description: 'External Storefront Order #8801 (3x Single-Origin Espresso)',
    customerName: 'Efua Mensah',
    customerEmail: 'efua@buyer.gh',
    customerPhone: '+233 24 777 8899',
  });
  assert.equal(session.amountMinor, '34500');
  assert.equal(session.orderReference, 'ORD-EXT-2026-8801');
  assert.equal(session.status, 'REQUIRES_ACTION');

  // Verify public checkout projection includes merchant's supportedPaymentMethods
  const pubSession = service.getPublicPaymentIntentById(session.id);
  assert.ok(pubSession);
  assert.deepEqual(pubSession!.supportedPaymentMethods, ['MTN_MOMO_GH', 'CARD_3DS']);

  // Verify external merchant backend can list and retrieve its checkout session
  const listed = service.listDeveloperCheckoutSessions(bizId, { status: 'REQUIRES_ACTION' });
  assert.ok(listed.some((s) => s.id === session.id));
  const fetched = service.getDeveloperCheckoutForm(bizId, session.id);
  assert.equal(fetched?.id, session.id);

  // Attempt payment with disabled method (TELECEL_CASH_GH) -> must be rejected
  assert.throws(
    () =>
      service.confirmPaymentIntent({
        paymentIntentId: session.id,
        paymentMethod: 'TELECEL_CASH_GH',
        payerIdentifier: '+233 20 111 2233',
      }),
    /not enabled for/i
  );

  // Complete payment with enabled method (MTN_MOMO_GH) -> succeeds, settles net balance, and emits signed webhook
  const confirmed = service.confirmPaymentIntent({
    paymentIntentId: session.id,
    paymentMethod: 'MTN_MOMO_GH',
    payerIdentifier: '+233 24 777 8899',
  });
  assert.equal(confirmed.intent.status, 'SUCCEEDED');
  assert.ok(confirmed.transaction);
  assert.equal(confirmed.transaction.status, 'SUCCEEDED');
  assert.equal(confirmed.transaction.amountMinor, '34500');

  const verifiedAfterPay = service.getDeveloperCheckoutForm(bizId, session.id);
  assert.equal(verifiedAfterPay?.status, 'SUCCEEDED');
});

test('CUSTOMER DATA FIELDS & MOBILE CHECKOUT LAYOUT: Merchant configures customer information fields and 3-in-1 / 2-in-1 mobile form layout', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_kwame_mensah_01');
  const bizId = 'biz_accra_roasters_01';

  // Reject empty customer fields array
  assert.throws(
    () =>
      service.updateBusinessSettings({
        businessId: bizId,
        checkoutCustomerFields: [],
      }),
    /at least one customer information field/i
  );

  // Configure merchant to collect FULL_NAME, EMAIL, PHONE, DELIVERY_ADDRESS, ORDER_NOTE and use 2in1 mobile layout
  const updated = service.updateBusinessSettings({
    businessId: bizId,
    checkoutCustomerFields: ['FULL_NAME', 'EMAIL', 'PHONE', 'DELIVERY_ADDRESS', 'ORDER_NOTE'],
    mobileCheckoutLayout: '2in1',
  });

  assert.deepEqual(updated.checkoutCustomerFields, [
    'FULL_NAME',
    'EMAIL',
    'PHONE',
    'DELIVERY_ADDRESS',
    'ORDER_NOTE',
  ]);
  assert.equal(updated.mobileCheckoutLayout, '2in1');

  // Verify public preview and public checkout session expose the configured fields and mobile layout
  const preview = service.getPublicPaymentIntentById('preview');
  assert.ok(preview);
  assert.deepEqual(preview.checkoutCustomerFields, [
    'FULL_NAME',
    'EMAIL',
    'PHONE',
    'DELIVERY_ADDRESS',
    'ORDER_NOTE',
  ]);
  assert.equal(preview.mobileCheckoutLayout, '2in1');

  const intent = service.createPaymentIntent({
    merchantBusinessId: bizId,
    currency: 'GHS',
    amountMinor: 18500n,
    description: 'Mobile 2-in-1 Checkout Order',
  });
  const pubIntent = service.getPublicPaymentIntentById(intent.id);
  assert.ok(pubIntent);
  assert.deepEqual(pubIntent.checkoutCustomerFields, [
    'FULL_NAME',
    'EMAIL',
    'PHONE',
    'DELIVERY_ADDRESS',
    'ORDER_NOTE',
  ]);
  assert.equal(pubIntent.mobileCheckoutLayout, '2in1');

  // Link subscription product prod_espresso_sub_01 to the checkout form
  const linkedBiz = service.updateBusinessSettings({
    businessId: bizId,
    defaultCheckoutProductId: 'prod_espresso_sub_01',
  });
  assert.equal(linkedBiz.defaultCheckoutProductId, 'prod_espresso_sub_01');

  // Verify /checkout/preview and /checkout/prod_espresso_sub_01 resolve with the product's price and line item instead of 0.00
  const linkedPreview = service.getPublicPaymentIntentById('preview');
  assert.ok(linkedPreview);
  assert.equal(linkedPreview.productId, 'prod_espresso_sub_01');
  assert.equal(linkedPreview.amountMinor, '48000');
  assert.equal(linkedPreview.formattedAmount, 'GH₵480.00');
  assert.equal(linkedPreview.lineItems?.length, 1);

  const directProdCheckout = service.getPublicPaymentIntentById('prod_espresso_sub_01');
  assert.ok(directProdCheckout);
  assert.equal(directProdCheckout.id, 'prod_espresso_sub_01');
  assert.equal(directProdCheckout.productId, 'prod_espresso_sub_01');
  assert.equal(directProdCheckout.amountMinor, '48000');
});


