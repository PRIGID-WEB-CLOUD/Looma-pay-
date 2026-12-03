import test from 'node:test';
import assert from 'node:assert/strict';
import { LoomaPayPlatformService } from './platform';
import { calculateCartPricingMinor, validateCustomerEnteredAmount } from './checkoutPricing';

test('CART PRICING ENGINE: computes exact BigInt subtotal, tax, discount, fee, and validates bounds', () => {
  const usdCart = calculateCartPricingMinor({
    currency: 'USD',
    items: [
      { id: 'c1', name: 'Single-Origin Espresso', quantity: 3, unitPriceMinor: 2500n },
      { id: 'c2', name: 'Ceramic Pour-Over', quantity: 2, unitPriceMinor: 4250n },
    ],
    taxRateBps: 800, // 8% of $160.00 = $12.80 (1280n)
    discountMinor: 1000n, // -$10.00
    feeMinor: 750n, // +$7.50 shipping
  });

  // Subtotal: 7500 + 8500 = 16000 ($160.00)
  // Total: 16000 + 1280 - 1000 + 750 = 17030 ($170.30)
  assert.equal(usdCart.subtotalMinor, 16000n);
  assert.equal(usdCart.taxMinor, 1280n);
  assert.equal(usdCart.discountMinor, 1000n);
  assert.equal(usdCart.feeMinor, 750n);
  assert.equal(usdCart.totalMinor, 17030n);
  assert.equal(usdCart.formattedTotal, '$170.30');

  assert.throws(
    () =>
      calculateCartPricingMinor({
        currency: 'USD',
        items: [{ name: 'Bad Qty', quantity: 0, unitPriceMinor: 1000n }],
      }),
    /positive whole-number quantity/i
  );

  assert.throws(
    () =>
      calculateCartPricingMinor({
        currency: 'USD',
        items: [{ name: 'Over-discounted', quantity: 1, unitPriceMinor: 1000n }],
        discountMinor: 1500n,
      }),
    /greater than zero after discounts/i
  );

  assert.throws(
    () =>
      validateCustomerEnteredAmount({
        amountMinor: 500n,
        currency: 'USD',
        minAmountMinor: 1000n,
      }),
    /Minimum payment amount/i
  );

  assert.throws(
    () =>
      validateCustomerEnteredAmount({
        amountMinor: 25000n,
        currency: 'USD',
        maxAmountMinor: 20000n,
      }),
    /Maximum payment amount/i
  );
});

test('ORDER-LINKED CHECKOUT: retrieves amount & USD currency from order without manual amount or invoice', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_kwame_mensah_01'); // Owner of Accra Artisan Roasters (has GHS & USD accounts)
  const bizId = 'biz_accra_roasters_01';

  // Ensure seeded USD order exists and is OPEN
  const usdOrder = service.getMerchantOrder('ord_usd_export_4410');
  assert.ok(usdOrder);
  assert.equal(usdOrder.currency, 'USD');
  assert.equal(usdOrder.formattedTotal, '$705.00');

  // Reject cross-currency override against order currency
  assert.throws(
    () =>
      service.createPaymentIntent({
        merchantBusinessId: bizId,
        orderId: 'ord_usd_export_4410',
        currency: 'GHS',
      }),
    /Currency mismatch/i
  );

  // Reject customer-enters mode on order-backed checkout
  assert.throws(
    () =>
      service.createPaymentIntent({
        merchantBusinessId: bizId,
        orderId: 'ord_usd_export_4410',
        checkoutMode: 'CUSTOMER_ENTERS_AMOUNT',
      }),
    /FIXED_AMOUNT/i
  );

  // Create checkout linked to USD order with tampered manual amountMinor — backend MUST ignore tampered amount and inherit order total & currency
  const orderCheckout = service.createPaymentIntent({
    merchantBusinessId: bizId,
    orderId: 'ord_usd_export_4410',
    amountMinor: 100n, // Tampered value that must be ignored
  });

  assert.ok(orderCheckout.id.startsWith('pi_'));
  assert.ok(orderCheckout.transactionReference.startsWith('TXN-'));
  assert.equal(orderCheckout.checkoutMode, 'FIXED_AMOUNT');
  assert.equal(orderCheckout.pricingSource, 'ORDER');
  assert.equal(orderCheckout.currency, 'USD');
  assert.equal(orderCheckout.amountMinor, '70500');
  assert.equal(orderCheckout.formattedAmount, '$705.00');
  assert.equal(orderCheckout.orderReference, 'ORD-US-4410');
  assert.equal(orderCheckout.linkedInvoiceNumber, undefined);
  assert.equal(orderCheckout.lineItems?.length, 1);

  // Attempting to modify fixed order amount at confirmation is blocked
  assert.throws(
    () =>
      service.confirmPaymentIntent({
        paymentIntentId: orderCheckout.id,
        paymentMethod: 'CARD_3DS',
        payerIdentifier: '4242 •••• •••• 4242',
        customerAmountMinor: 100n,
      }),
    /Fixed checkout amounts cannot be modified/i
  );

  // Attempting to tamper via PATCH update is blocked for order-backed checkouts
  assert.throws(
    () =>
      service.updatePaymentIntent({
        paymentIntentId: orderCheckout.id,
        amountMinor: 100n,
      }),
    /locked to the linked order/i
  );

  // Confirming succeeds in USD, marks order PAID, auto-generates invoice post-payment, and balances ledger
  const settled = service.confirmPaymentIntent({
    paymentIntentId: orderCheckout.id,
    paymentMethod: 'CARD_3DS',
    payerIdentifier: '4242 •••• •••• 4242',
  });
  assert.equal(settled.intent.status, 'SUCCEEDED');
  assert.equal(settled.transaction?.currency, 'USD');
  assert.equal(settled.transaction?.formattedAmount, '$705.00');
  assert.ok(settled.intent.generatedInvoiceNumber?.startsWith('INV-'));
  assert.equal(service.getMerchantOrder('ord_usd_export_4410')?.status, 'PAID');
  assert.equal(service.ledger.verifyLedgerIntegrity().valid, true);

  // Creating another checkout on already-PAID order is rejected
  assert.throws(
    () =>
      service.createPaymentIntent({
        merchantBusinessId: bizId,
        orderId: 'ord_usd_export_4410',
      }),
    /paid/i
  );
});

test('CART-LINKED CHECKOUT: calculates line items, tax, discount, and fees on backend without manual amount or invoice', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });
  service.switchActiveUser('usr_kwame_mensah_01');
  const bizId = 'biz_accra_roasters_01';

  // 1. Seeded GHS cart: (14000 * 3) + (9500 * 2) = 61000 subtotal + 3050 tax - 2000 discount + 2500 fee = 64550 (GH₵645.50)
  const cartCheckout = service.createPaymentIntent({
    merchantBusinessId: bizId,
    cartId: 'cart_gh_cafe_bundle',
  });

  assert.equal(cartCheckout.checkoutMode, 'FIXED_AMOUNT');
  assert.equal(cartCheckout.pricingSource, 'CART');
  assert.equal(cartCheckout.currency, 'GHS');
  assert.equal(cartCheckout.subtotalMinor, '61000');
  assert.equal(cartCheckout.taxMinor, '3050');
  assert.equal(cartCheckout.discountMinor, '2000');
  assert.equal(cartCheckout.feeMinor, '2500');
  assert.equal(cartCheckout.amountMinor, '64550');
  assert.equal(cartCheckout.formattedAmount, 'GH₵645.50');
  assert.equal(cartCheckout.linkedInvoiceNumber, undefined);
  assert.ok(cartCheckout.transactionReference.startsWith('TXN-'));

  const settledCart = service.confirmPaymentIntent({
    paymentIntentId: cartCheckout.id,
    paymentMethod: 'MTN_MOMO_GH',
    payerIdentifier: '+233 24 891 4402',
  });
  assert.equal(settledCart.intent.status, 'SUCCEEDED');
  assert.equal(service.getShoppingCart('cart_gh_cafe_bundle')?.status, 'CHECKED_OUT');

  // 2. Dynamic cartItems payload passed directly with optional linkedInvoiceNumber
  const inlineCartCheckout = service.createPaymentIntent({
    merchantBusinessId: bizId,
    currency: 'USD',
    cartItems: [
      { name: 'Roastery Cupping Kit', quantity: 2, unitPriceMinor: 5000n },
      { name: 'Digital Scale', quantity: 1, unitPriceMinor: 4000n },
    ],
    taxRateBps: 500, // 5% of $140.00 = $7.00
    discountMinor: 1000n, // -$10.00
    feeMinor: 800n, // +$8.00 shipping
    linkedInvoiceNumber: 'INV-CUSTOM-902',
  });

  assert.equal(inlineCartCheckout.pricingSource, 'CART');
  assert.equal(inlineCartCheckout.currency, 'USD');
  assert.equal(inlineCartCheckout.amountMinor, '14500'); // $145.00
  assert.equal(inlineCartCheckout.formattedAmount, '$145.00');
  assert.equal(inlineCartCheckout.linkedInvoiceNumber, 'INV-CUSTOM-902');
  assert.equal(inlineCartCheckout.orderReference, 'INV-CUSTOM-902');
  assert.equal(service.ledger.verifyLedgerIntegrity().valid, true);
});

test('CUSTOMER_ENTERS_AMOUNT & CURRENCY INHERITANCE: new USD/GBP merchants never default to GHS and support open payment requests', () => {
  const service = new LoomaPayPlatformService({ seedDemoData: true });

  // Register a brand new USD business (no GHS accounts at all)
  const usdReg = service.registerAccount({
    accountType: 'BUSINESS',
    fullName: 'Maya Lin',
    email: 'maya@pacificroast.us',
    password: 'StrongPassword2026!',
    defaultCurrency: 'USD',
    businessName: 'Pacific Roast Co.',
    industry: 'Food & Hospitality',
    annualRevenue: '$100,000–$499,999',
    employeeCount: '11–50',
  });

  service.runAsUser(usdReg.user.id, () => {
    const snap = service.getFullPlatformSnapshot({ scopeForUser: true });
    const usdBiz = snap.businesses[0];
    assert.equal(usdBiz.defaultCurrency, 'USD');
    assert.equal(snap.accounts[0].currency, 'USD');

    // Create a CUSTOMER_ENTERS_AMOUNT checkout WITHOUT specifying currency, amount, or invoice
    const openUsdCheckout = service.createPaymentIntent({
      merchantBusinessId: usdBiz.id,
      checkoutMode: 'CUSTOMER_ENTERS_AMOUNT',
      minAmountMinor: 1000n, // $10.00 min
      maxAmountMinor: 50000n, // $500.00 max
      description: 'Flexible Wholesale Retainer',
    });

    assert.equal(openUsdCheckout.checkoutMode, 'CUSTOMER_ENTERS_AMOUNT');
    assert.equal(openUsdCheckout.pricingSource, 'CUSTOMER_ENTERED');
    assert.equal(openUsdCheckout.currency, 'USD'); // Must inherit USD, never GHS!
    assert.equal(openUsdCheckout.amountMinor, null);
    assert.equal(openUsdCheckout.formattedAmount, 'Customer enters (USD)');
    assert.equal(openUsdCheckout.linkedInvoiceNumber, undefined);
    assert.ok(openUsdCheckout.transactionReference.startsWith('TXN-'));

    // Public projection hides sensitive fields and exposes CUSTOMER_ENTERS_AMOUNT mode
    const pub = service.getPublicPaymentIntentById(openUsdCheckout.id);
    assert.ok(pub);
    assert.equal(pub.checkoutMode, 'CUSTOMER_ENTERS_AMOUNT');
    assert.equal(pub.currency, 'USD');
    assert.equal(pub.amountMinor, null);

    // Reject missing, zero, below-min, or above-max customer amounts
    assert.throws(
      () =>
        service.confirmPaymentIntent({
          paymentIntentId: openUsdCheckout.id,
          paymentMethod: 'CARD_3DS',
          payerIdentifier: '4242 •••• •••• 4242',
        }),
      /valid payment amount in USD/i
    );
    assert.throws(
      () =>
        service.confirmPaymentIntent({
          paymentIntentId: openUsdCheckout.id,
          paymentMethod: 'CARD_3DS',
          payerIdentifier: '4242 •••• •••• 4242',
          customerAmountMinor: 500n,
        }),
      /Minimum payment amount/i
    );
    assert.throws(
      () =>
        service.confirmPaymentIntent({
          paymentIntentId: openUsdCheckout.id,
          paymentMethod: 'CARD_3DS',
          payerIdentifier: '4242 •••• •••• 4242',
          customerAmountMinor: 75000n,
        }),
      /Maximum payment amount/i
    );

    // Complete with valid customer-entered amount ($185.50)
    const settled = service.confirmPaymentIntent({
      paymentIntentId: openUsdCheckout.id,
      paymentMethod: 'CARD_3DS',
      payerIdentifier: '4242 •••• •••• 4242',
      customerAmountMinor: 18550n,
    });
    assert.equal(settled.intent.status, 'SUCCEEDED');
    assert.equal(settled.intent.amountMinor, '18550');
    assert.equal(settled.intent.formattedAmount, '$185.50');
    assert.equal(settled.transaction?.currency, 'USD');
    assert.equal(settled.transaction?.formattedAmount, '$185.50');
    assert.ok(settled.intent.generatedInvoiceNumber?.startsWith('INV-'));
  });

  // Also check permanent account default checkout supports switching to CUSTOMER_ENTERS_AMOUNT while remaining non-deletable
  service.runAsUser(usdReg.user.id, () => {
    const snap = service.getFullPlatformSnapshot({ scopeForUser: true });
    const defaultChk = snap.paymentIntents.find((p) => p.isAccountDefault);
    assert.ok(defaultChk);
    assert.equal(defaultChk.currency, 'USD');
    assert.equal(defaultChk.deletable, false);

    const toggled = service.updatePaymentIntent({
      paymentIntentId: defaultChk.id,
      checkoutMode: 'CUSTOMER_ENTERS_AMOUNT',
      description: 'Open Tips & Custom Orders',
    });
    assert.equal(toggled.checkoutMode, 'CUSTOMER_ENTERS_AMOUNT');
    assert.equal(toggled.amountMinor, null);

    // Still non-deletable
    assert.throws(() => service.deletePaymentIntent(defaultChk.id), /cannot be deleted/i);
  });

  assert.equal(service.ledger.verifyLedgerIntegrity().valid, true);
});
