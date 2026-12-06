import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  getBanksByCountry,
  getBanksByCountryWithLogos,
  getMobileMoney,
  getSupportedCountries,
  resolveMobileMoneyByPhone,
} from './directoryService.ts';
import {
  createConfiguredConnectorRegistry,
  getConnectorDiscoverySummary,
  getConnectorEnvPrefix,
  hasConfiguredConnectorExecution,
} from './connectorRegistry.ts';
import {
  buildBusinessPayoutPayloadDetails,
  buildPersonalBankTransferDetails,
  buildPersonalMomoTransferDetails,
  isGlobalBankRegion,
  mapDirectoryProviderToCheckoutRail,
  resolveInitialBusinessPayoutCountry,
  resolveInitialPersonalTransferCountry,
  resolveInitialSettlementRegion,
  resolveOnboardingCallingCode,
  resolveOnboardingCurrencyForCountry,
  resolveSettlementCurrencyForDirectoryCountry,
} from '../utils/connectDirectoryClient.ts';
import { createLoomaPayApp } from '../app.ts';

async function withTestServer(
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = createLoomaPayApp({ autoPersist: false });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Failed to bind ephemeral HTTP test server.');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('Connect Directory Service: serves 54 African countries, banks with domains, and mobile-money providers without runtime fs', () => {
  const countries = getSupportedCountries();
  assert.equal(countries.length, 54);
  assert.ok(countries.some((c) => c.code === 'GH' && c.currency === 'GHS'));
  assert.ok(countries.some((c) => c.code === 'KE' && c.currency === 'KES'));
  assert.ok(countries.some((c) => c.code === 'NG' && c.currency === 'NGN'));
  assert.ok(countries.some((c) => c.code === 'SN' && c.currency === 'XOF'));

  const ghBanks = getBanksByCountry('GH');
  assert.ok(ghBanks.length >= 10);
  assert.ok(ghBanks.some((b) => b.slug === 'absa-bank-ghana'));

  const enrichedNoKey = getBanksByCountryWithLogos('GH', { clientId: null });
  const absaNoKey = enrichedNoKey.find((b) => b.slug === 'absa-bank-ghana');
  assert.ok(absaNoKey);
  assert.equal(absaNoKey.brand_domain, 'absa.africa');
  assert.equal(absaNoKey.logo_url, null);

  const enrichedWithKey = getBanksByCountryWithLogos('GH', { clientId: 'test_bf_key' });
  const absaWithKey = enrichedWithKey.find((b) => b.slug === 'absa-bank-ghana');
  assert.ok(absaWithKey?.logo_url?.startsWith('https://cdn.brandfetch.io/domain/absa.africa'));

  const keMomo = getMobileMoney('KE');
  assert.ok(keMomo.providers.some((p) => p.id === 'ke-mpesa'));
});

test('Connect Directory Service: MSISDN phone prefix resolution detects operator and rejects mismatches cleanly', () => {
  const ghMtn = resolveMobileMoneyByPhone('+233248914402');
  assert.equal(ghMtn.country, 'GH');
  assert.equal(ghMtn.confidence, 'prefix_match');
  assert.equal(ghMtn.matched_prefix, '24');
  assert.ok(ghMtn.matches.some((m) => m.id === 'gh-mtn-momo'));

  const ghTelecel = resolveMobileMoneyByPhone('0205541190', 'GH');
  assert.equal(ghTelecel.country, 'GH');
  assert.equal(ghTelecel.matched_prefix, '20');
  assert.ok(ghTelecel.matches.some((m) => m.id === 'gh-telecel-cash'));

  const keMpesa = resolveMobileMoneyByPhone('+254712345678');
  assert.equal(keMpesa.country, 'KE');
  assert.ok(keMpesa.matches.some((m) => m.id === 'ke-mpesa'));

  assert.throws(
    () => resolveMobileMoneyByPhone('+254712345678', 'GH'),
    (err: any) => err?.code === 'COUNTRY_PHONE_MISMATCH'
  );

  assert.throws(
    () => resolveMobileMoneyByPhone('abc-not-a-phone'),
    (err: any) => err?.code === 'INVALID_PHONE_NUMBER'
  );
});

test('Connector Registry: fails closed without env secrets and instantiates only configured adapters', () => {
  const emptyRegistry = createConfiguredConnectorRegistry({});
  assert.deepEqual(emptyRegistry.list(), []);
  assert.equal(hasConfiguredConnectorExecution({}), false);

  const emptySummary = getConnectorDiscoverySummary({});
  assert.equal(emptySummary.executionEnabled, false);
  assert.deepEqual(emptySummary.configuredConnectorIds, []);
  assert.equal(emptySummary.protocols.length, 16);
  assert.equal(emptySummary.implementedConnectorIds.length, 126);
  assert.equal(emptySummary.availableAdapters.length, 126);
  assert.ok(emptySummary.availableAdapters.every((a) => a.configured === false));

  const wavePrefix = getConnectorEnvPrefix('sn-wave');
  assert.equal(wavePrefix, 'LOOMA_CONNECT_SN_WAVE');

  const testEnv = {
    [`${wavePrefix}_API_KEY`]: 'wave_test_key_for_unit_registry_check',
    [`${wavePrefix}_ENVIRONMENT`]: 'sandbox',
  };
  const configuredRegistry = createConfiguredConnectorRegistry(testEnv);
  assert.equal(hasConfiguredConnectorExecution(testEnv), true);
  assert.equal(configuredRegistry.has('sn-wave'), true);
  assert.equal(configuredRegistry.has('gh-mtn-momo'), false);

  const summaryWithWave = getConnectorDiscoverySummary(testEnv);
  assert.equal(summaryWithWave.executionEnabled, true);
  assert.deepEqual(summaryWithWave.configuredConnectorIds, ['sn-wave']);
});

test('Connect UI Client Helpers: map regions, currencies, and allowed checkout rails without silent overrides', () => {
  assert.equal(isGlobalBankRegion('GLOBAL_US'), true);
  assert.equal(isGlobalBankRegion('GH'), false);

  assert.equal(resolveInitialSettlementRegion('US'), 'GLOBAL_US');
  assert.equal(resolveInitialSettlementRegion('GB'), 'GLOBAL_UK');
  assert.equal(resolveInitialSettlementRegion('KE'), 'KE');
  assert.equal(resolveInitialSettlementRegion(undefined), 'GH');

  assert.equal(resolveSettlementCurrencyForDirectoryCountry('GHS', 'USD'), 'GHS');
  assert.equal(resolveSettlementCurrencyForDirectoryCountry('KES', 'USD'), 'KES');
  assert.equal(resolveSettlementCurrencyForDirectoryCountry('NGN', 'USD'), 'NGN');
  assert.equal(resolveSettlementCurrencyForDirectoryCountry('XOF', 'USD'), 'EUR');
  assert.equal(resolveSettlementCurrencyForDirectoryCountry('UGX', 'USD'), 'USD');

  assert.equal(
    mapDirectoryProviderToCheckoutRail('gh-mtn-momo', ['MTN_MOMO_GH', 'CARD_3DS']),
    'MTN_MOMO_GH'
  );
  assert.equal(
    mapDirectoryProviderToCheckoutRail('gh-telecel-cash', ['MTN_MOMO_GH', 'CARD_3DS']),
    null
  );
  assert.equal(
    mapDirectoryProviderToCheckoutRail('ke-mpesa', ['MTN_MOMO_GH', 'TELECEL_CASH_GH']),
    null
  );
});

test('Connect Directory HTTP API: serves countries, banks, mobile money, MSISDN resolution, and connector status', async () => {
  await withTestServer(async (baseUrl) => {
    const countriesRes = await fetch(`${baseUrl}/v1/connect/directory/countries`);
    assert.equal(countriesRes.status, 200);
    const countriesBody = await countriesRes.json();
    assert.equal(countriesBody.count, 54);
    assert.equal(countriesBody.countries.length, 54);

    const ghBanksRes = await fetch(`${baseUrl}/v1/connect/directory/countries/GH/banks`);
    assert.equal(ghBanksRes.status, 200);
    const ghBanksBody = await ghBanksRes.json();
    assert.equal(ghBanksBody.country, 'GH');
    assert.ok(ghBanksBody.count >= 10);
    assert.ok(ghBanksBody.banks.some((b: any) => b.slug === 'absa-bank-ghana' && b.brand_domain === 'absa.africa'));

    const unknownCountryRes = await fetch(`${baseUrl}/v1/connect/directory/countries/ZZ/banks`);
    assert.equal(unknownCountryRes.status, 404);

    const invalidCodeRes = await fetch(`${baseUrl}/v1/connect/directory/countries/GHA/banks`);
    assert.equal(invalidCodeRes.status, 400);

    const keMomoRes = await fetch(`${baseUrl}/v1/connect/directory/countries/KE/mobile-money`);
    assert.equal(keMomoRes.status, 200);
    const keMomoBody = await keMomoRes.json();
    assert.equal(keMomoBody.country, 'KE');
    assert.ok(keMomoBody.providers.some((p: any) => p.id === 'ke-mpesa'));

    const resolveRes = await fetch(
      `${baseUrl}/v1/connect/directory/mobile-money/resolve?phone=${encodeURIComponent('+233248914402')}`
    );
    assert.equal(resolveRes.status, 200);
    const resolveBody = await resolveRes.json();
    assert.equal(resolveBody.country, 'GH');
    assert.equal(resolveBody.matched_prefix, '24');
    assert.ok(resolveBody.matches.some((m: any) => m.id === 'gh-mtn-momo'));

    const missingPhoneRes = await fetch(`${baseUrl}/v1/connect/directory/mobile-money/resolve`);
    assert.equal(missingPhoneRes.status, 400);

    const mismatchRes = await fetch(
      `${baseUrl}/v1/connect/directory/mobile-money/resolve?phone=${encodeURIComponent('+254712345678')}&country=GH`
    );
    assert.equal(mismatchRes.status, 400);

    const connectorsRes = await fetch(`${baseUrl}/v1/connect/directory/connectors`);
    assert.equal(connectorsRes.status, 200);
    const connectorsBody = await connectorsRes.json();
    assert.equal(connectorsBody.executionEnabled, false);
    assert.deepEqual(connectorsBody.configuredConnectorIds, []);
    assert.equal(connectorsBody.protocols.length, 16);
    assert.equal(connectorsBody.implementedConnectorIds.length, 126);
    assert.equal(connectorsBody.availableAdapters.length, 126);

    const healthRes = await fetch(`${baseUrl}/v1/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = await healthRes.json();
    assert.equal(healthBody.liveMoneyActive, false);
  });
});

test('Personal Transfer Discovery Helpers: resolve country by wallet currency and build bank/MoMo transfer payloads', () => {
  const countries = getSupportedCountries();

  assert.equal(resolveInitialPersonalTransferCountry(countries, 'MOBILE_MONEY', 'GHS'), 'GH');
  assert.equal(resolveInitialPersonalTransferCountry(countries, 'MOBILE_MONEY', 'KES'), 'KE');
  assert.equal(resolveInitialPersonalTransferCountry(countries, 'BANK_TRANSFER', 'NGN'), 'NG');
  assert.equal(resolveInitialPersonalTransferCountry(countries, 'BANK_TRANSFER', 'USD'), 'INTL');
  assert.notEqual(resolveInitialPersonalTransferCountry(countries, 'MOBILE_MONEY', 'USD'), 'INTL');
  assert.equal(resolveInitialPersonalTransferCountry([], 'BANK_TRANSFER', 'GHS'), '');

  const bankDetails = buildPersonalBankTransferDetails({
    recipientName: 'Kwame Mensah',
    bankName: 'Absa Bank Ghana',
    accountNumber: '1441002938102',
    routingOrSwiftCode: '030100',
    countryCode: 'GH',
    countryName: 'Ghana',
  });
  assert.equal(bankDetails.recipientLabel, 'Kwame Mensah (Absa Bank Ghana)');
  assert.equal(bankDetails.recipientIdentifier, 'Acc: 1441002938102 · Code/SWIFT: 030100 · Ghana');
  assert.match(bankDetails.defaultDescription, /Absa Bank Ghana/);

  const intlBankDetails = buildPersonalBankTransferDetails({
    recipientName: 'Jane Doe',
    bankName: 'Clearing Bank',
    accountNumber: 'GB29NWBK60161331926819',
    routingOrSwiftCode: 'NWBKGB2L',
    countryCode: 'INTL',
  });
  assert.equal(
    intlBankDetails.recipientIdentifier,
    'Acc: GB29NWBK60161331926819 · Code/SWIFT: NWBKGB2L · International SWIFT/IBAN'
  );

  const momoDetails = buildPersonalMomoTransferDetails({
    recipientName: 'Ama Osei',
    phoneNumber: '+233248914402',
    providerName: 'MTN Mobile Money',
    countryName: 'Ghana',
  });
  assert.equal(momoDetails.recipientLabel, 'Ama Osei (MTN Mobile Money)');
  assert.equal(momoDetails.recipientIdentifier, '+233248914402 (MTN Mobile Money · Ghana)');
  assert.match(momoDetails.defaultDescription, /MTN Mobile Money/);
});

test('Personal Transfer HTTP API: executes Mobile Money and Bank transfers using Connect-discovered directories', async () => {
  await withTestServer(async (baseUrl) => {
    const uniqueEmail = `personal-connect-${Date.now()}@example.com`;
    const registerRes = await fetch(`${baseUrl}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountType: 'PERSONAL',
        fullName: 'Kweku Appiah',
        email: uniqueEmail,
        password: 'TestUser2026!Secure',
        defaultCurrency: 'GHS',
      }),
    });
    assert.equal(registerRes.status, 201);
    const registerBody = await registerRes.json();
    const token = registerBody.token;
    assert.ok(token);
    const ghsAccount = registerBody.snapshot.accounts.find(
      (a: any) => a.ownerType === 'USER' && a.currency === 'GHS'
    );
    assert.ok(ghsAccount);

    const depositRes = await fetch(`${baseUrl}/v1/accounts/${ghsAccount.id}/deposit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        amountDisplay: '500.00',
        channel: 'MTN_MOMO_GH',
        description: 'Test wallet funding',
      }),
    });
    assert.equal(depositRes.status, 201);

    const resolveRes = await fetch(
      `${baseUrl}/v1/connect/directory/mobile-money/resolve?phone=${encodeURIComponent('0248914402')}&country=GH`
    );
    assert.equal(resolveRes.status, 200);
    const resolved = await resolveRes.json();
    assert.equal(resolved.matches[0].id, 'gh-mtn-momo');

    const momoDetails = buildPersonalMomoTransferDetails({
      recipientName: 'Ama Osei',
      phoneNumber: resolved.normalized_phone,
      providerName: resolved.matches[0].name,
      countryName: resolved.country_name,
    });

    const momoTransferRes = await fetch(`${baseUrl}/v1/transfers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        senderAccountId: ghsAccount.id,
        transferChannel: 'MOBILE_MONEY',
        recipientLabel: momoDetails.recipientLabel,
        recipientIdentifier: momoDetails.recipientIdentifier,
        currency: 'GHS',
        amountDisplay: '50.00',
        description: momoDetails.defaultDescription,
      }),
    });
    assert.equal(momoTransferRes.status, 201);
    const momoTransferBody = await momoTransferRes.json();
    assert.equal(momoTransferBody.transaction.channel, 'MOBILE_MONEY');
    assert.equal(
      momoTransferBody.transaction.metadata.recipientLabel,
      `Ama Osei (${resolved.matches[0].name})`
    );

    const banksRes = await fetch(`${baseUrl}/v1/connect/directory/countries/GH/banks`);
    assert.equal(banksRes.status, 200);
    const banksBody = await banksRes.json();
    const absa = banksBody.banks.find((b: any) => b.slug === 'absa-bank-ghana');
    assert.ok(absa);

    const bankDetails = buildPersonalBankTransferDetails({
      recipientName: 'Kwame Mensah',
      bankName: absa.name,
      accountNumber: '1441002938102',
      routingOrSwiftCode: absa.code,
      countryCode: 'GH',
      countryName: 'Ghana',
    });

    const bankTransferRes = await fetch(`${baseUrl}/v1/transfers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        senderAccountId: ghsAccount.id,
        transferChannel: 'BANK_TRANSFER',
        recipientLabel: bankDetails.recipientLabel,
        recipientIdentifier: bankDetails.recipientIdentifier,
        currency: 'GHS',
        amountDisplay: '100.00',
        description: bankDetails.defaultDescription,
      }),
    });
    assert.equal(bankTransferRes.status, 201);
    const bankTransferBody = await bankTransferRes.json();
    assert.equal(bankTransferBody.transaction.channel, 'BANK_TRANSFER');
    assert.equal(
      bankTransferBody.transaction.metadata.recipientIdentifier,
      `Acc: 1441002938102 · Code/SWIFT: ${absa.code} · Ghana`
    );
  });
});

test('Business Payout Discovery Helpers: resolve country and format Bank/Mobile Money payout payloads', () => {
  const countries = getSupportedCountries();

  assert.equal(resolveInitialBusinessPayoutCountry(countries, 'BANK_ACCOUNT', 'GH', 'GHS'), 'GH');
  assert.equal(resolveInitialBusinessPayoutCountry(countries, 'MOBILE_MONEY', 'KE', 'KES'), 'KE');
  assert.equal(resolveInitialBusinessPayoutCountry(countries, 'BANK_ACCOUNT', null, 'USD'), 'INTL');
  assert.notEqual(resolveInitialBusinessPayoutCountry(countries, 'MOBILE_MONEY', 'US', 'USD'), 'INTL');
  assert.equal(resolveInitialBusinessPayoutCountry([], 'BANK_ACCOUNT', 'GH', 'GHS'), '');

  const bankPayout = buildBusinessPayoutPayloadDetails({
    destinationType: 'BANK_ACCOUNT',
    recipientName: 'Accra Roasters Ltd',
    providerName: 'Absa Bank Ghana',
    accountOrPhone: '1441002938102',
    bankCodeOrSwift: '030100',
    countryCode: 'GH',
    countryName: 'Ghana',
  });
  assert.equal(bankPayout.destinationType, 'BANK_ACCOUNT');
  assert.equal(bankPayout.destinationProvider, 'Absa Bank Ghana · 030100 · Ghana');
  assert.equal(bankPayout.destinationAccountMasked, '1441002938102');

  const momoPayout = buildBusinessPayoutPayloadDetails({
    destinationType: 'MOBILE_MONEY',
    recipientName: 'Ama Supplier',
    providerName: 'MTN Mobile Money',
    accountOrPhone: '+233248914402',
    countryCode: 'GH',
    countryName: 'Ghana',
  });
  assert.equal(momoPayout.destinationType, 'MOBILE_MONEY');
  assert.equal(momoPayout.destinationProvider, 'MTN Mobile Money · Ghana');
  assert.equal(momoPayout.destinationAccountMasked, '+233248914402');
});

test('Business Payouts & Hosted Checkout LOOMA_WALLET HTTP API: enforces Connect payout fields and rejects non-Looma checkout payers', async () => {
  await withTestServer(async (baseUrl) => {
    const bizEmail = `biz-connect-${Date.now()}@example.com`;
    const bizRegRes = await fetch(`${baseUrl}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountType: 'BUSINESS',
        fullName: 'Kofi Merchant',
        businessName: 'Kumasi Spice Exports',
        industry: 'Logistics & Trade',
        annualRevenue: '$100,000–$499,999',
        employeeCount: '11–50',
        email: bizEmail,
        password: 'BizUser2026!Secure',
        defaultCurrency: 'GHS',
      }),
    });
    assert.equal(bizRegRes.status, 201);
    const bizRegBody = await bizRegRes.json();
    const bizToken = bizRegBody.token;
    const bizId = bizRegBody.snapshot.businesses[0].id;
    const merchantAcc = bizRegBody.snapshot.accounts.find(
      (a: any) => a.ownerType === 'BUSINESS' && a.currency === 'GHS'
    );
    assert.ok(merchantAcc);

    const fundBizRes = await fetch(`${baseUrl}/v1/accounts/${merchantAcc.id}/deposit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bizToken}`,
      },
      body: JSON.stringify({
        amountDisplay: '1000.00',
        channel: 'BANK_TRANSFER',
        description: 'Treasury float deposit',
      }),
    });
    assert.equal(fundBizRes.status, 201);

    // Reject payout missing Connect-selected provider/account (no hardcoded defaults)
    const missingPayoutRes = await fetch(`${baseUrl}/v1/businesses/${bizId}/payouts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bizToken}`,
      },
      body: JSON.stringify({
        sourceAccountId: merchantAcc.id,
        destinationType: 'BANK_ACCOUNT',
        destinationName: 'Accra Supplier',
        amountDisplay: '50.00',
      }),
    });
    assert.equal(missingPayoutRes.status, 400);

    // Execute Bank payout from Connect directory
    const ghBanksRes = await fetch(`${baseUrl}/v1/connect/directory/countries/GH/banks`);
    const ghBanksBody = await ghBanksRes.json();
    const absa = ghBanksBody.banks.find((b: any) => b.slug === 'absa-bank-ghana');
    assert.ok(absa);

    const bankPayoutPayload = buildBusinessPayoutPayloadDetails({
      destinationType: 'BANK_ACCOUNT',
      recipientName: 'Accra Packaging Ltd',
      providerName: absa.name,
      accountOrPhone: '1441002938102',
      bankCodeOrSwift: absa.code,
      countryCode: 'GH',
      countryName: 'Ghana',
    });

    const bankPayoutRes = await fetch(`${baseUrl}/v1/businesses/${bizId}/payouts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bizToken}`,
      },
      body: JSON.stringify({
        sourceAccountId: merchantAcc.id,
        ...bankPayoutPayload,
        amountDisplay: '100.00',
      }),
    });
    assert.equal(bankPayoutRes.status, 201);
    const bankPayoutBody = await bankPayoutRes.json();
    assert.equal(bankPayoutBody.payout.destinationType, 'BANK_ACCOUNT');
    assert.match(bankPayoutBody.payout.destinationProvider, /Absa Bank Ghana/);

    // Execute Mobile Money payout from Connect MSISDN resolution
    const resolveRes = await fetch(
      `${baseUrl}/v1/connect/directory/mobile-money/resolve?phone=${encodeURIComponent('0248914402')}&country=GH`
    );
    const resolved = await resolveRes.json();
    const momoPayoutPayload = buildBusinessPayoutPayloadDetails({
      destinationType: 'MOBILE_MONEY',
      recipientName: 'Ama Logistics',
      providerName: resolved.matches[0].name,
      accountOrPhone: resolved.normalized_phone,
      countryCode: 'GH',
      countryName: resolved.country_name,
    });

    const momoPayoutRes = await fetch(`${baseUrl}/v1/businesses/${bizId}/payouts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bizToken}`,
      },
      body: JSON.stringify({
        sourceAccountId: merchantAcc.id,
        ...momoPayoutPayload,
        amountDisplay: '75.00',
      }),
    });
    assert.equal(momoPayoutRes.status, 201);
    const momoPayoutBody = await momoPayoutRes.json();
    assert.equal(momoPayoutBody.payout.destinationType, 'MOBILE_MONEY');
    assert.match(momoPayoutBody.payout.destinationProvider, new RegExp(resolved.matches[0].name));

    // Create hosted checkout intent
    const intentRes = await fetch(`${baseUrl}/v1/payment-intents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bizToken}`,
      },
      body: JSON.stringify({
        merchantAccountId: merchantAcc.id,
        amountDisplay: '60.00',
        description: 'Single Origin Export Box',
        customerName: 'Guest Buyer',
        customerEmail: 'nonlooma-buyer@example.com',
      }),
    });
    assert.equal(intentRes.status, 201);
    const intentBody = await intentRes.json();
    const intentId = intentBody.intent.id;

    // Register a separate Personal Looma Pay user and fund their wallet
    const personalEmail = `payer-connect-${Date.now()}@example.com`;
    const personalRegRes = await fetch(`${baseUrl}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountType: 'PERSONAL',
        fullName: 'Yaa Payer',
        email: personalEmail,
        password: 'PayerUser2026!Secure',
        defaultCurrency: 'GHS',
      }),
    });
    assert.equal(personalRegRes.status, 201);
    const personalRegBody = await personalRegRes.json();
    const personalToken = personalRegBody.token;
    const personalAcc = personalRegBody.snapshot.accounts.find(
      (a: any) => a.ownerType === 'USER' && a.currency === 'GHS'
    );
    assert.ok(personalAcc);

    const fundPersonalRes = await fetch(`${baseUrl}/v1/accounts/${personalAcc.id}/deposit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${personalToken}`,
      },
      body: JSON.stringify({
        amountDisplay: '200.00',
        channel: 'MTN_MOMO_GH',
        description: 'Topup for checkout',
      }),
    });
    assert.equal(fundPersonalRes.status, 201);

    // 1. Non-Looma user attempting LOOMA_WALLET on public checkout is rejected
    const nonUserPayRes = await fetch(`${baseUrl}/v1/public/checkout/${intentId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paymentMethod: 'LOOMA_WALLET',
        payerIdentifier: 'nonlooma-buyer@example.com',
        customerName: 'Guest Buyer',
        customerEmail: 'nonlooma-buyer@example.com',
      }),
    });
    assert.equal(nonUserPayRes.status, 400);
    const nonUserPayBody = await nonUserPayRes.json();
    assert.match(nonUserPayBody.error, /No Looma Pay account found/i);

    // 2. Existing Looma user without auth session is rejected requiring sign-in
    const unauthUserPayRes = await fetch(`${baseUrl}/v1/public/checkout/${intentId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paymentMethod: 'LOOMA_WALLET',
        payerIdentifier: personalEmail,
        customerName: 'Yaa Payer',
        customerEmail: personalEmail,
      }),
    });
    assert.equal(unauthUserPayRes.status, 400);
    const unauthUserPayBody = await unauthUserPayRes.json();
    assert.match(unauthUserPayBody.error, /Sign in to your Looma Pay account/i);

    // 3. Authenticated Looma user paying with LOOMA_WALLET succeeds and debits their wallet
    const authUserPayRes = await fetch(`${baseUrl}/v1/public/checkout/${intentId}/complete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${personalToken}`,
      },
      body: JSON.stringify({
        paymentMethod: 'LOOMA_WALLET',
        payerIdentifier: personalEmail,
        customerName: 'Yaa Payer',
        customerEmail: personalEmail,
      }),
    });
    assert.equal(authUserPayRes.status, 201);
    const authUserPayBody = await authUserPayRes.json();
    assert.equal(authUserPayBody.intent.status, 'SUCCEEDED');
    assert.equal(authUserPayBody.receipt.paymentMethod, 'LOOMA_WALLET');
    assert.equal(authUserPayBody.receipt.customerIdentity.model, 'looma_account');

    const afterSnapRes = await fetch(`${baseUrl}/v1/platform/snapshot`, {
      headers: { Authorization: `Bearer ${personalToken}` },
    });
    assert.equal(afterSnapRes.status, 200);
    const afterSnap = await afterSnapRes.json();
    const afterPersonalAcc = afterSnap.accounts.find((a: any) => a.id === personalAcc.id);
    assert.equal(afterPersonalAcc.balance.availableMinor, '14000');
  });
});

test('Onboarding Discovery Helpers & HTTP Registration: resolve currency/calling code and persist countryCode + phone', async () => {
  const countries = getSupportedCountries();

  assert.equal(resolveOnboardingCurrencyForCountry('GH', countries, 'USD'), 'GHS');
  assert.equal(resolveOnboardingCurrencyForCountry('KE', countries, 'USD'), 'KES');
  assert.equal(resolveOnboardingCurrencyForCountry('NG', countries, 'USD'), 'NGN');
  assert.equal(resolveOnboardingCurrencyForCountry('SN', countries, 'USD'), 'EUR');
  assert.equal(resolveOnboardingCurrencyForCountry('GB', countries, 'USD'), 'GBP');
  assert.equal(resolveOnboardingCurrencyForCountry('US', countries, 'GHS'), 'USD');

  assert.equal(resolveOnboardingCallingCode('GH', countries), '+233');
  assert.equal(resolveOnboardingCallingCode('KE', countries), '+254');
  assert.equal(resolveOnboardingCallingCode('GB', countries), '+44');
  assert.equal(resolveOnboardingCallingCode('US', countries), '+1');

  await withTestServer(async (baseUrl) => {
    const badCurrencyRes = await fetch(`${baseUrl}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountType: 'PERSONAL',
        fullName: 'Bad Currency User',
        email: `bad-cur-${Date.now()}@example.com`,
        password: 'ValidPassword2026!',
        countryCode: 'UG',
        defaultCurrency: 'UGX',
      }),
    });
    assert.equal(badCurrencyRes.status, 400);

    const badCountryRes = await fetch(`${baseUrl}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountType: 'PERSONAL',
        fullName: 'Bad Country User',
        email: `bad-ctry-${Date.now()}@example.com`,
        password: 'ValidPassword2026!',
        countryCode: 'KENYA',
        defaultCurrency: 'KES',
      }),
    });
    assert.equal(badCountryRes.status, 400);

    const keRes = await fetch(`${baseUrl}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountType: 'BUSINESS',
        countryCode: 'KE',
        fullName: 'Wanjiku Kamau',
        phone: '+254712345678',
        businessName: 'Nairobi Roasters Ltd',
        industry: 'Retail & Commerce',
        annualRevenue: '$50,000–$99,999',
        employeeCount: '6–10',
        email: `wanjiku-${Date.now()}@example.ke`,
        password: 'KenyaBiz2026!Secure',
        defaultCurrency: 'KES',
      }),
    });
    assert.equal(keRes.status, 201);
    const keBody = await keRes.json();
    assert.equal(keBody.user.countryCode, 'KE');
    assert.equal(keBody.user.phone, '+254712345678');
    assert.equal(keBody.snapshot.financialProfile.jurisdiction, 'KE');
    assert.equal(keBody.snapshot.financialProfile.defaultCurrency, 'KES');
    assert.equal(keBody.snapshot.businesses[0].countryCode, 'KE');
    assert.equal(keBody.snapshot.businesses[0].contactPhone, '+254712345678');
  });
});

test('All-Providers Connector Coverage: all 126 active providers across 54 African countries have fail-closed connector adapters', async () => {
  const {
    createConnector,
    hasConnectorAdapter,
    listAvailableConnectorAdapters,
    ConnectorConfigurationError,
    ConnectorNotImplementedError,
  } = await import('../../packages/looma-pay-connect/packages/connectors/src/index.js');

  const countries = getSupportedCountries();
  assert.equal(countries.length, 54);

  const allProviders = countries.flatMap((c) => getMobileMoney(c.code).providers);
  assert.equal(allProviders.length, 127);

  const activeProviders = allProviders.filter((p) => p.integration_status !== 'inactive');
  const inactiveProviders = allProviders.filter((p) => p.integration_status === 'inactive');
  assert.equal(activeProviders.length, 126);
  assert.equal(inactiveProviders.length, 1);
  assert.equal(inactiveProviders[0].id, 'sd-mtn-momo');

  // Inactive provider must NOT resolve an active connector adapter
  assert.equal(hasConnectorAdapter(inactiveProviders[0]), false);
  assert.throws(
    () => createConnector('sd-mtn-momo', { credentials: {} }),
    (err: any) => err instanceof ConnectorNotImplementedError
  );

  // Every single active provider across all 54 countries must resolve an adapter and fail closed without credentials
  for (const provider of activeProviders) {
    assert.equal(
      hasConnectorAdapter(provider),
      true,
      `Expected active provider ${provider.id} (${provider.country}) to have a connector adapter`
    );
    assert.throws(
      () => createConnector(provider.id, { credentials: {} }),
      (err: any) => err instanceof ConnectorConfigurationError,
      `Expected ${provider.id} to fail closed with ConnectorConfigurationError when credentials are omitted`
    );
  }

  // Build synthetic runtime env for all 126 active adapters and verify all 126 register in createConfiguredConnectorRegistry
  const adapters = listAvailableConnectorAdapters();
  assert.equal(adapters.length, 126);

  const fullEnv: Record<string, string> = {};
  for (const adapter of adapters) {
    const prefix = getConnectorEnvPrefix(adapter.providerId);
    for (const field of adapter.credentialFields.requiredForCollect) {
      const envField = field
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .toUpperCase();
      fullEnv[`${prefix}_${envField}`] = `test_${adapter.providerId}_${field}`;
    }
  }

  const fullRegistry = createConfiguredConnectorRegistry(fullEnv);
  assert.equal(fullRegistry.list().length, 126);

  // Verify execution of representative new protocol adapters with deterministic mock fetch
  const mockFetch: typeof globalThis.fetch = async (input: any) => {
    const url = String(input);
    let bodyObj: Record<string, unknown> = {
      access_token: 'mock_oauth_token',
      expires_in: 3600,
      token: 'mock_fabric_token',
      status: 'SUCCESS',
      code: '200',
      responseCode: '2001',
      output_ResponseCode: 'INS-0',
      output_TransactionID: 'tx_vodacom_1',
      output_ConversationID: 'conv_vodacom_1',
      transactionId: 'tx_generic_1',
      ecocashReference: 'tx_ecocash_1',
      zeepay_id: 'tx_zeepay_1',
      serverCorrelationId: 'tx_mvola_1',
      CheckoutRequestID: 'ws_CO_et_mpesa_1',
      ResponseCode: '0',
      biz_content: { prepay_id: 'prepay_telebirr_1', merch_order_id: 'ref_1' },
      data: { orderNo: 'order_palmpay_1', orderId: 'ref_1', orderStatus: 2, availableBalance: 50000 },
      params: { transactionId: 'tx_waafi_1', referenceId: 'ref_1', state: 'APPROVED' },
    };
    if (url.includes('/oauth') || url.includes('/token')) {
      bodyObj = { access_token: 'mock_oauth_token', token: 'mock_fabric_token', expires_in: 3600 };
    }
    return new Response(JSON.stringify(bodyObj), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  // Test Safaricom Ethiopia (et-mpesa)
  const etMpesa = createConnector(
    'et-mpesa',
    {
      environment: 'sandbox',
      credentials: {
        consumerKey: 'ck',
        consumerSecret: 'cs',
        shortCode: '174379',
        passkey: 'pk',
        callbackUrl: 'https://merchant.example.com/webhooks/et-mpesa',
      },
    },
    { fetch: mockFetch }
  );
  const etCollect = await etMpesa.collect({
    amount: 150,
    currency: 'ETB',
    payerPhoneNumber: '+251700123456',
    referenceId: 'ref_et_1',
  });
  assert.equal(etCollect.providerId, 'et-mpesa');
  assert.equal(etCollect.providerTransactionId, 'ws_CO_et_mpesa_1');

  // Test Telebirr (et-telebirr)
  const telebirr = createConnector(
    'et-telebirr',
    {
      environment: 'sandbox',
      credentials: {
        fabricAppId: 'fab_1',
        appSecret: 'sec_1',
        merchantAppId: 'mapp_1',
        merchantCode: 'mcode_1',
        notifyUrl: 'https://merchant.example.com/webhooks/et-telebirr',
      },
    },
    { fetch: mockFetch }
  );
  const tbCollect = await telebirr.collect({
    amount: 200,
    currency: 'ETB',
    payerPhoneNumber: '+251911234567',
    referenceId: 'ref_tb_1',
  });
  assert.equal(tbCollect.providerId, 'et-telebirr');
  assert.equal(tbCollect.providerTransactionId, 'prepay_telebirr_1');

  // Test PalmPay (ng-palmpay)
  const palmpay = createConnector(
    'ng-palmpay',
    {
      environment: 'sandbox',
      credentials: {
        appId: 'app_1',
        merchantId: 'merch_1',
        apiKey: 'key_1',
      },
    },
    { fetch: mockFetch }
  );
  const ppCollect = await palmpay.collect({
    amount: 5000,
    currency: 'NGN',
    payerPhoneNumber: '+2348031234567',
    referenceId: 'ref_pp_1',
  });
  assert.equal(ppCollect.providerId, 'ng-palmpay');
  assert.equal(ppCollect.status, 'succeeded');

  // Test Standard National MoMo (ao-unitel-money)
  const unitel = createConnector(
    'ao-unitel-money',
    {
      environment: 'sandbox',
      credentials: {
        apiKey: 'unitel_key',
        merchantId: 'unitel_merch',
      },
    },
    { fetch: mockFetch }
  );
  const aoCollect = await unitel.collect({
    amount: 1000,
    currency: 'AOA',
    payerPhoneNumber: '+244923123456',
    referenceId: 'ref_ao_1',
  });
  assert.equal(aoCollect.providerId, 'ao-unitel-money');
  assert.equal(aoCollect.status, 'succeeded');
});

test('All-Bank-Providers Connector Coverage: all 260 bank providers across 54 African countries have fail-closed connector adapters across 9 bank protocols', async () => {
  const {
    createBankConnector,
    createConnector,
    getBankConnectorProtocolDefinitions,
    getImplementedBankConnectorIds,
    hasBankConnectorAdapter,
    listAvailableBankConnectorAdapters,
    ConnectorConfigurationError,
    ConnectorValidationError,
  } = await import('../../packages/looma-pay-connect/packages/connectors/src/index.js');
  const {
    getBankProvider,
    getBankProviders,
  } = await import('./directoryService.ts');

  const countries = getSupportedCountries();
  assert.equal(countries.length, 54);

  const allBanks = getBankProviders();
  assert.equal(allBanks.length, 260);

  // Every country in the 54-country directory has at least 1 bank provider with an active connector adapter
  for (const country of countries) {
    const countryBanks = getBankProviders({ country: country.code });
    assert.ok(
      countryBanks.length >= 1,
      `Expected country ${country.code} to have at least 1 bank provider`
    );
    for (const bank of countryBanks) {
      assert.equal(
        hasBankConnectorAdapter(bank),
        true,
        `Expected bank ${bank.id} (${bank.country}) to have a bank connector adapter`
      );
      assert.throws(
        () => createBankConnector(bank.id, { credentials: {} }),
        (err: any) => err instanceof ConnectorConfigurationError,
        `Expected bank ${bank.id} to fail closed without credentials`
      );
      assert.throws(
        () => createConnector(bank.id, { credentials: {} }),
        (err: any) => err instanceof ConnectorConfigurationError,
        `Expected createConnector(${bank.id}) to fail closed without credentials`
      );
    }
  }

  const bankProtocols = getBankConnectorProtocolDefinitions();
  assert.equal(bankProtocols.length, 16);
  assert.equal(getImplementedBankConnectorIds().length, 260);

  const bankAdapters = listAvailableBankConnectorAdapters();
  assert.equal(bankAdapters.length, 260);

  // Verify regional interbank switch mappings for domestic banks across key African zones
  const adapterMap = new Map(bankAdapters.map((a) => [a.providerId, a.protocol]));
  const ngDomesticBank = getBankProviders({ country: 'NG' }).find((b) => b.slug.includes('zenith') || b.slug.includes('guaranty') || b.slug.includes('first-bank'));
  const ghDomesticBank = getBankProviders({ country: 'GH' }).find((b) => b.slug.includes('gcb') || b.slug.includes('fidelity') || b.slug.includes('calbank'));
  const keDomesticBank = getBankProviders({ country: 'KE' }).find((b) => b.slug.includes('co-operative') || b.slug.includes('ncba') || b.slug.includes('diamond'));
  const zaDomesticBank = getBankProviders({ country: 'ZA' }).find((b) => b.slug.includes('capitec') || b.slug.includes('nedbank') || b.slug.includes('investec'));
  const egDomesticBank = getBankProviders({ country: 'EG' }).find((b) => b.slug.includes('national-bank') || b.slug.includes('cib') || b.slug.includes('banque-misr'));
  const snDomesticBank = getBankProviders({ country: 'SN' }).find((b) => !b.slug.includes('ecobank') && !b.slug.includes('uba'));
  const cmDomesticBank = getBankProviders({ country: 'CM' }).find((b) => !b.slug.includes('ecobank') && !b.slug.includes('uba') && !b.slug.includes('access'));

  assert.ok(ngDomesticBank);
  assert.ok(ghDomesticBank);
  assert.ok(keDomesticBank);
  assert.ok(zaDomesticBank);
  assert.ok(egDomesticBank);
  assert.ok(snDomesticBank);
  assert.ok(cmDomesticBank);

  assert.equal(adapterMap.get(ngDomesticBank.id), 'nibss-nip');
  assert.equal(adapterMap.get(ghDomesticBank.id), 'ghipss-gip');
  assert.equal(adapterMap.get(keDomesticBank.id), 'pesalink-ipsl');
  assert.equal(adapterMap.get(zaDomesticBank.id), 'payshap-bankserv');
  assert.equal(adapterMap.get(egDomesticBank.id), 'ipn-egypt');
  assert.equal(adapterMap.get(snDomesticBank.id), 'gim-uemoa');
  assert.equal(adapterMap.get(cmDomesticBank.id), 'gimac-cemac');
  // And pan-African bank brands continue to resolve to their direct group Open APIs
  assert.equal(adapterMap.get('gh-bank-ecobank-ghana'), 'ecobank-open-banking');
  assert.equal(adapterMap.get('gh-bank-absa-bank-ghana'), 'absa-open-banking');

  // Lookup by country + slug, canonical bank ID, or slug alone
  const absaGh = getBankProvider('GH', 'absa-bank-ghana');
  assert.ok(absaGh);
  assert.equal(absaGh.id, 'gh-bank-absa-bank-ghana');
  assert.equal(getBankProvider('gh-bank-absa-bank-ghana')?.slug, 'absa-bank-ghana');
  assert.equal(getBankProvider('absa-bank-ghana')?.id, 'gh-bank-absa-bank-ghana');

  // Build synthetic runtime env for all 260 bank adapters and verify all 260 register in createConfiguredConnectorRegistry
  const bankEnv: Record<string, string> = {};
  for (const adapter of bankAdapters) {
    const prefix = getConnectorEnvPrefix(adapter.providerId);
    for (const field of adapter.credentialFields.requiredForCollect) {
      const envField = field
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .toUpperCase();
      bankEnv[`${prefix}_${envField}`] = `test_${adapter.providerId}_${field}`;
    }
  }

  const configuredBanksRegistry = createConfiguredConnectorRegistry(bankEnv);
  assert.equal(configuredBanksRegistry.list().length, 260);
  const discoveryWithBanks = getConnectorDiscoverySummary(bankEnv);
  assert.equal(discoveryWithBanks.executionEnabled, true);
  assert.equal(discoveryWithBanks.implementedBankConnectorIds.length, 260);
  assert.equal(discoveryWithBanks.configuredBankConnectorIds.length, 260);
  assert.equal(discoveryWithBanks.totalImplementedProviders, 386);

  // Verify execution of representative bank protocol adapters with deterministic mock fetch
  const mockBankFetch: typeof globalThis.fetch = async () => {
    return new Response(
      JSON.stringify({
        token: 'mock_bank_token',
        access_token: 'mock_bank_token',
        accessToken: 'mock_bank_token',
        expires_in: 3600,
        responseCode: '00',
        actionCode: '000',
        status: 'SUCCESS',
        transactionId: 'tx_bank_1',
        transactionRef: 'tx_ecobank_1',
        paymentId: 'tx_absa_1',
        ftReference: 'tx_kcb_1',
        paymentReference: 'tx_access_1',
        sessionId: 'tx_nibss_1',
        gipSessionId: 'tx_ghipss_1',
        ipslTransactionId: 'tx_pesalink_1',
        shapReference: 'tx_payshap_1',
        ipnReference: 'tx_ipn_1',
        gimReference: 'tx_gim_1',
        gimacReference: 'tx_gimac_1',
        availableBalance: 250000,
        data: {
          transactionId: 'tx_jenga_1',
          status: 'SUCCESS',
          balances: [{ amount: 250000 }],
        },
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  };

  // 1. Ecobank (gh-bank-ecobank-ghana)
  const ecobank = createBankConnector(
    'gh-bank-ecobank-ghana',
    {
      environment: 'sandbox',
      credentials: {
        clientId: 'eco_cid',
        clientSecret: 'eco_sec',
        sourceAccountNumber: '1441002938102',
      },
    },
    { fetch: mockBankFetch }
  );
  const ecoDisburse = await ecobank.disburse({
    amount: 1200,
    currency: 'GHS',
    recipientAccountNumber: '0012345678901',
    referenceId: 'ref_eco_1',
  } as any);
  assert.equal(ecoDisburse.providerId, 'gh-bank-ecobank-ghana');
  assert.equal(ecoDisburse.status, 'succeeded');

  // 2. Absa (gh-bank-absa-bank-ghana)
  const absa = createConnector(
    'gh-bank-absa-bank-ghana',
    {
      environment: 'sandbox',
      credentials: {
        clientId: 'absa_cid',
        clientSecret: 'absa_sec',
        sourceAccountNumber: '1441002938102',
      },
    },
    { fetch: mockBankFetch }
  );
  const absaCollect = await absa.collect({
    amount: 450,
    currency: 'GHS',
    payerAccountNumber: '998877665544',
    referenceId: 'ref_absa_1',
  } as any);
  assert.equal(absaCollect.providerId, 'gh-bank-absa-bank-ghana');
  assert.equal(absaCollect.status, 'succeeded');

  // Reject invalid short account number
  await assert.rejects(
    () =>
      absa.collect({
        amount: 450,
        currency: 'GHS',
        payerAccountNumber: '12',
        referenceId: 'ref_absa_bad',
      } as any),
    (err: any) => err instanceof ConnectorValidationError
  );

  // 3. Equity Jenga (ke-bank-equity-bank-kenya)
  const equity = createBankConnector(
    'ke-bank-equity-bank-kenya',
    {
      environment: 'sandbox',
      credentials: {
        apiKey: 'eq_key',
        merchantCode: 'eq_mcode',
        consumerSecret: 'eq_sec',
        sourceAccountNumber: '011029384756',
      },
    },
    { fetch: mockBankFetch }
  );
  const eqDisburse = await equity.disburse({
    amount: 5000,
    currency: 'KES',
    recipientAccountNumber: '022098765432',
    referenceId: 'ref_eq_1',
  } as any);
  assert.equal(eqDisburse.providerId, 'ke-bank-equity-bank-kenya');
  assert.equal(eqDisburse.status, 'succeeded');

  // 4. NIBSS NIP (Nigerian domestic bank) & GhIPSS GIP (Ghanaian domestic bank)
  const ngConnector = createBankConnector(
    ngDomesticBank.id,
    {
      environment: 'sandbox',
      credentials: {
        clientId: 'nibss_cid',
        clientSecret: 'nibss_sec',
        sourceAccountNumber: '0123456789',
      },
    },
    { fetch: mockBankFetch }
  );
  const ngDisburse = await ngConnector.disburse({
    amount: 15000,
    currency: 'NGN',
    recipientAccountNumber: '0234567891',
    referenceId: 'ref_nibss_1',
  } as any);
  assert.equal(ngDisburse.providerId, ngDomesticBank.id);
  assert.equal(ngDisburse.status, 'succeeded');

  // 5. Standardized National EFT (ao-bank-bai-angola)
  const bai = createBankConnector(
    'ao-bank-bai-angola',
    {
      environment: 'sandbox',
      credentials: {
        apiKey: 'bai_key',
        merchantId: 'bai_merch',
        sourceAccountNumber: 'AO06004000001234567890123',
      },
    },
    { fetch: mockBankFetch }
  );
  const baiDisburse = await bai.disburse({
    amount: 25000,
    currency: 'AOA',
    recipientAccountNumber: 'AO06004000009876543210987',
    referenceId: 'ref_bai_1',
  } as any);
  assert.equal(baiDisburse.providerId, 'ao-bank-bai-angola');
  assert.equal(baiDisburse.status, 'succeeded');

  // Verify HTTP API /v1/connect/directory/bank-connectors & enriched /countries/GH/banks
  await withTestServer(async (baseUrl) => {
    const bankConnectorsRes = await fetch(`${baseUrl}/v1/connect/directory/bank-connectors`);
    assert.equal(bankConnectorsRes.status, 200);
    const bankConnectorsBody = await bankConnectorsRes.json();
    assert.equal(bankConnectorsBody.protocols.length, 16);
    assert.equal(bankConnectorsBody.count, 260);
    assert.equal(bankConnectorsBody.implementedBankConnectorIds.length, 260);

    const ghBankConnectorsRes = await fetch(
      `${baseUrl}/v1/connect/directory/bank-connectors?country=GH`
    );
    assert.equal(ghBankConnectorsRes.status, 200);
    const ghBankConnectorsBody = await ghBankConnectorsRes.json();
    assert.ok(ghBankConnectorsBody.count >= 10);
    assert.ok(
      ghBankConnectorsBody.availableBankAdapters.every((a: any) => a.countryCode === 'GH')
    );

    const ghBanksRes = await fetch(`${baseUrl}/v1/connect/directory/countries/GH/banks`);
    assert.equal(ghBanksRes.status, 200);
    const ghBanksBody = await ghBanksRes.json();
    assert.ok(
      ghBanksBody.banks.every(
        (b: any) =>
          typeof b.provider_id === 'string' &&
          b.provider_id.startsWith('gh-bank-') &&
          typeof b.connector_protocol === 'string' &&
          b.connector_available === true
      )
    );
  });
});

test('Live connector execution in checkout, transfer, payout, webhook settlement, and status/balance endpoints', async () => {
  const connectorCalls: Array<{ url: string; method: string }> = [];
  const mockLiveConnectorFetch: typeof globalThis.fetch = async (url, init) => {
    const urlStr = String(url);
    const method = (init?.method || 'GET').toUpperCase();
    connectorCalls.push({ url: urlStr, method });

    if (urlStr.includes('/token')) {
      return new Response(
        JSON.stringify({
          access_token: 'live_test_token',
          token: 'live_test_token',
          expires_in: 3600,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (urlStr.includes('/requesttopay') && method === 'POST') {
      return new Response('', { status: 202 });
    }

    return new Response(
      JSON.stringify({
        status: 'SUCCESSFUL',
        responseCode: '00',
        actionCode: '000',
        financialTransactionId: 'fin_tx_live_99',
        paymentId: 'absa_pay_99',
        gipSessionId: 'gip_sess_99',
        availableBalance: '18500.00',
        currency: 'GHS',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const liveConnectorEnv: Record<string, string> = {
    LOOMA_CONNECT_ENV: 'sandbox',
    LOOMA_CONNECT_GH_MTN_MOMO_SUBSCRIPTION_KEY: 'mtn_col_sub',
    LOOMA_CONNECT_GH_MTN_MOMO_API_USER: 'mtn_col_user',
    LOOMA_CONNECT_GH_MTN_MOMO_API_KEY: 'mtn_col_key',
    LOOMA_CONNECT_GH_MTN_MOMO_DISBURSEMENT_SUBSCRIPTION_KEY: 'mtn_dis_sub',
    LOOMA_CONNECT_GH_MTN_MOMO_DISBURSEMENT_API_USER: 'mtn_dis_user',
    LOOMA_CONNECT_GH_MTN_MOMO_DISBURSEMENT_API_KEY: 'mtn_dis_key',
    LOOMA_CONNECT_GH_BANK_ABSA_BANK_GHANA_CLIENT_ID: 'absa_cid',
    LOOMA_CONNECT_GH_BANK_ABSA_BANK_GHANA_CLIENT_SECRET: 'absa_sec',
    LOOMA_CONNECT_GH_BANK_ABSA_BANK_GHANA_SOURCE_ACCOUNT_NUMBER: '1441002938102',
  };

  const app = createLoomaPayApp({
    autoPersist: false,
    connectorEnv: liveConnectorEnv,
    connectorFetch: mockLiveConnectorFetch,
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // 1. Verify /v1/health reports liveMoneyActive === true when connectorEnv is configured
    const healthRes = await fetch(`${baseUrl}/v1/health`);
    const healthBody = await healthRes.json();
    assert.equal(healthBody.liveMoneyActive, true);

    // 2. Register a Business merchant account to create a checkout intent & test payout
    const bizEmail = `live.biz.${Date.now()}@looma.africa`;
    const regBizRes = await fetch(`${baseUrl}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Kofi Mensah',
        email: bizEmail,
        phone: '+233244112233',
        password: 'Password123!',
        countryCode: 'GH',
        defaultCurrency: 'GHS',
        accountType: 'BUSINESS',
        businessName: 'Accra Solar Grid Ltd',
        industry: 'Retail & Commerce',
        annualRevenue: '$100,000–$499,999',
        employeeCount: '11–50',
      }),
    });
    assert.equal(regBizRes.status, 201);
    const regBizBody = await regBizRes.json();
    const bizToken = regBizBody.token as string;
    const bizProfile = regBizBody.snapshot.businesses[0];
    const bizGhsAccount = regBizBody.snapshot.accounts.find(
      (a: any) => a.ownerType === 'BUSINESS' && a.currency === 'GHS'
    );
    assert.ok(bizProfile);
    assert.ok(bizGhsAccount);

    // Fund business treasury account so it can execute payouts
    const fundBizRes = await fetch(`${baseUrl}/v1/accounts/${bizGhsAccount.id}/deposit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bizToken}`,
      },
      body: JSON.stringify({
        amountDisplay: '500.00',
        channel: 'BANK_TRANSFER',
        description: 'Initial treasury funding',
      }),
    });
    assert.equal(fundBizRes.status, 201);

    // Create a checkout intent
    const createIntentRes = await fetch(`${baseUrl}/v1/payment-intents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bizToken}`,
      },
      body: JSON.stringify({
        merchantAccountId: bizGhsAccount.id,
        amountDisplay: '150.00',
        description: 'Solar Inverter Deposit',
        customerName: 'Ama Osei',
        customerEmail: 'buyer@looma.africa',
      }),
    });
    assert.equal(createIntentRes.status, 201);
    const createIntentBody = await createIntentRes.json();
    const intentId = createIntentBody.intent.id as string;

    // Complete checkout with MTN MoMo Ghana -> triggers live gh-mtn-momo connector.collect()
    // Phase 1.3: async provider "pending" MUST return 202 PROCESSING (never 201 SUCCEEDED) and must not credit funds early.
    const completeRes = await fetch(`${baseUrl}/v1/public/checkout/${intentId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paymentMethod: 'MTN_MOMO_GH',
        payerIdentifier: '+233244998877',
        payerName: 'Ama Osei',
        receiptEmail: 'buyer@looma.africa',
      }),
    });
    assert.equal(completeRes.status, 202);
    const completeBody = await completeRes.json();
    assert.equal(completeBody.pendingConfirmation, true);
    assert.equal(completeBody.intent.status, 'PROCESSING');
    assert.equal(completeBody.connectorExecution.executed, true);
    assert.equal(completeBody.connectorExecution.providerId, 'gh-mtn-momo');
    assert.ok(completeBody.connectorExecution.providerTransactionId);

    // Authoritative provider webhook confirms the pending MoMo payment and credits merchant wallet
    const confirmWebhookRes = await fetch(`${baseUrl}/v1/webhooks/connect/gh-mtn-momo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        externalId: intentId,
        financialTransactionId: completeBody.connectorExecution.providerTransactionId,
        status: 'SUCCESSFUL',
        amount: '150.00',
        currency: 'GHS',
      }),
    });
    assert.equal(confirmWebhookRes.status, 200);
    const confirmWebhookBody = await confirmWebhookRes.json();
    assert.equal(confirmWebhookBody.settledIntentId, intentId);

    // 3. Test Business Payout over Absa Bank Ghana -> triggers live gh-bank-absa-bank-ghana connector.disburse()
    const payoutRes = await fetch(`${baseUrl}/v1/businesses/${bizProfile.id}/payouts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bizToken}`,
      },
      body: JSON.stringify({
        sourceAccountId: bizGhsAccount.id,
        destinationType: 'BANK_ACCOUNT',
        destinationProvider: 'Absa Bank Ghana · 030100 · Ghana',
        destinationAccountMasked: '034199887766',
        destinationName: 'Accra Solar Treasury',
        amountDisplay: '50.00',
      }),
    });
    assert.equal(payoutRes.status, 201);
    const payoutBody = await payoutRes.json();
    assert.equal(payoutBody.connectorExecution.executed, true);
    assert.equal(payoutBody.connectorExecution.providerId, 'gh-bank-absa-bank-ghana');
    assert.equal(payoutBody.connectorExecution.status, 'succeeded');

    // 4. Test inbound provider webhook settlement on an open payment intent
    const secondIntentRes = await fetch(`${baseUrl}/v1/payment-intents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bizToken}`,
      },
      body: JSON.stringify({
        merchantAccountId: bizGhsAccount.id,
        amountDisplay: '75.00',
        description: 'Webhook Settled Order',
        customerName: 'Kweku Appiah',
        customerEmail: 'webhook.buyer@looma.africa',
      }),
    });
    assert.equal(secondIntentRes.status, 201);
    const secondIntentId = (await secondIntentRes.json()).intent.id as string;

    const webhookRes = await fetch(`${baseUrl}/v1/webhooks/connect/gh-mtn-momo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        externalId: secondIntentId,
        financialTransactionId: 'mtn_wh_tx_77',
        status: 'SUCCESSFUL',
        amount: '75.00',
        currency: 'GHS',
      }),
    });
    assert.equal(webhookRes.status, 200);
    const webhookBody = await webhookRes.json();
    assert.equal(webhookBody.received, true);
    assert.equal(webhookBody.settledIntentId, secondIntentId);

    // 5. Test connector status & balance endpoints
    const statusRes = await fetch(
      `${baseUrl}/v1/connect/connectors/gh-mtn-momo/status/fin_tx_live_99`
    );
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.providerId, 'gh-mtn-momo');
    assert.equal(statusBody.status.status, 'succeeded');

    const balanceRes = await fetch(`${baseUrl}/v1/connect/connectors/gh-mtn-momo/balance`);
    assert.equal(balanceRes.status, 200);
    const balanceBody = await balanceRes.json();
    assert.equal(balanceBody.providerId, 'gh-mtn-momo');
    assert.equal(balanceBody.balance.availableBalance, 18500);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});






