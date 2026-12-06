import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createLiveHttpFxRateProvider, FxEngineService, FX_RATE_SCALE } from './fx.js';
import { createLoomaLedgerVirtualAccountAdapter } from './virtualAccounts.js';
import { createLoomaLedgerCardIssuingAdapter } from './issuing.js';
import { createLoomaPayApp } from '../app.js';

async function startTestServer() {
  const app = createLoomaPayApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { server, baseUrl };
}

async function apiJson(
  baseUrl: string,
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
) {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('createLiveHttpFxRateProvider parses exact decimal rates and throws without fallback on error', async () => {
  const provider = createLiveHttpFxRateProvider({
    baseUrl: 'https://fx.example.test/latest',
    fetchFn: async (input) => {
      assert.equal(String(input), 'https://fx.example.test/latest/USD');
      return new Response(
        JSON.stringify({
          result: 'success',
          time_last_update_utc: 'Fri, 04 Dec 2026 00:00:01 +0000',
          rates: { GHS: 15.425, EUR: 0.9185 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });

  const fx = new FxEngineService();
  fx.setRateProvider(provider);
  const quote = await fx.createQuote({
    ownerId: 'usr_fx_unit_1',
    sourceCurrency: 'USD',
    destinationCurrency: 'GHS',
    sourceAmountMinor: 10000n,
  });
  assert.equal(quote.status, 'OPEN');
  assert.equal(quote.midMarketRateScaled, (1542500000n).toString());
  assert.equal(BigInt(quote.midMarketRateScaled) > FX_RATE_SCALE, true);

  const failingProvider = createLiveHttpFxRateProvider({
    baseUrl: 'https://fx.example.test/latest',
    fetchFn: async () => new Response('upstream error', { status: 502 }),
  });
  await assert.rejects(() => failingProvider.getRate('USD', 'GHS'), /HTTP 502/);

  const missingPairProvider = createLiveHttpFxRateProvider({
    baseUrl: 'https://fx.example.test/latest',
    fetchFn: async () =>
      new Response(JSON.stringify({ result: 'success', rates: { EUR: 0.9 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  });
  await assert.rejects(() => missingPairProvider.getRate('USD', 'GHS'), /unavailable/);
});

test('createLoomaLedgerVirtualAccountAdapter provisions unique dynamic clearing accounts', async () => {
  const adapter = createLoomaLedgerVirtualAccountAdapter();
  const usdAcc = await adapter.provisionAccount({
    ownerId: 'usr_1',
    accountHolderName: 'Kwame Commerce Ltd',
    currency: 'USD',
    countryCode: 'US',
  });
  const eurAcc = await adapter.provisionAccount({
    ownerId: 'usr_1',
    accountHolderName: 'Kwame Commerce Ltd',
    currency: 'EUR',
    countryCode: 'DE',
  });

  assert.equal(usdAcc.partnerCode, 'LOOMA_CLEARING');
  assert.match(usdAcc.accountNumber, /^\d{10}$/);
  assert.ok(usdAcc.routingCode && usdAcc.routingCode.startsWith('LMUS'));
  assert.equal(usdAcc.iban, undefined);

  assert.match(eurAcc.accountNumber, /^\d{10}$/);
  assert.ok(eurAcc.iban && eurAcc.iban.startsWith('DE'));
  assert.notEqual(usdAcc.partnerAccountId, eurAcc.partnerAccountId);
});

test('createLoomaLedgerCardIssuingAdapter issues PCI-minimized card metadata only', async () => {
  const adapter = createLoomaLedgerCardIssuingAdapter();
  const ch = await adapter.createPartnerCardholder({
    fullName: 'Ama Mensah',
    email: 'ama@example.com',
    phone: '+233240001111',
    countryCode: 'GH',
  });
  const card = await adapter.issuePartnerCard({
    partnerCardholderId: ch.partnerCardholderId,
    cardType: 'VIRTUAL',
    brand: 'VISA',
    currency: 'USD',
  });

  assert.ok(ch.partnerCardholderId.startsWith('lch_'));
  assert.ok(card.partnerCardId.startsWith('lcard_'));
  assert.match(card.last4, /^\d{4}$/);
  assert.ok(card.expMonth >= 1 && card.expMonth <= 12);
  assert.ok(card.expYear >= new Date().getUTCFullYear() + 3);
  assert.equal('pan' in (card as Record<string, unknown>), false);
  assert.equal('cvv' in (card as Record<string, unknown>), false);
});

test('CardIssuingService exportState/hydrateState preserves cardholder full names across restarts', async () => {
  const { CardIssuingService } = await import('./issuing.js');
  const svc1 = new CardIssuingService();
  svc1.setPartnerAdapter(createLoomaLedgerCardIssuingAdapter());
  const ch = await svc1.createCardholder({
    ownerType: 'BUSINESS',
    ownerId: 'usr_persist_1',
    fullName: '  Kwame Boateng  ',
    email: 'kwame@example.com',
    phone: '+233240001234',
    countryCode: 'GH',
    kycVerified: true,
  });
  assert.equal(ch.fullName, 'Kwame Boateng');

  const exported = svc1.exportState();
  const svc2 = new CardIssuingService();
  svc2.setPartnerAdapter(createLoomaLedgerCardIssuingAdapter());
  svc2.hydrateState(exported);

  const restored = svc2.listCardholders('usr_persist_1');
  assert.equal(restored.length, 1);
  assert.equal(restored[0].id, ch.id);
  assert.equal(restored[0].fullName, 'Kwame Boateng');
});

test('Platform Suite HTTP endpoints support Virtual Accounts, Cards (with ownership enforcement), and Splits + Refund', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const regBiz = await apiJson(baseUrl, '/v1/auth/register', {
      method: 'POST',
      body: {
        accountType: 'BUSINESS',
        fullName: 'Suite Test Owner',
        email: `suite_biz_${unique}@example.com`,
        password: 'Password123!',
        phone: '+233240001122',
        countryCode: 'US',
        businessName: 'Suite Commerce Ltd',
        registrationNumber: `REG-${unique}`,
        industry: 'Retail & Commerce',
        annualRevenue: 'Below $10,000',
        employeeCount: '2–5',
        websiteUrl: 'https://suitecommerce.example',
      },
    });
    assert.equal(regBiz.status, 201, JSON.stringify(regBiz.data));
    const bizToken: string = regBiz.data.token;

    const regOther = await apiJson(baseUrl, '/v1/auth/register', {
      method: 'POST',
      body: {
        accountType: 'PERSONAL',
        fullName: 'Other User',
        email: `suite_other_${unique}@example.com`,
        password: 'Password123!',
        phone: '+233240009988',
        countryCode: 'US',
      },
    });
    assert.equal(regOther.status, 201);
    const otherToken: string = regOther.data.token;

    // Fetch business snapshot to get primary wallet
    const snap = await apiJson(baseUrl, '/v1/platform/snapshot', { token: bizToken });
    assert.equal(snap.status, 200);
    const primaryWallet = snap.data.accounts[0];
    assert.ok(primaryWallet?.id);

    // 1. Virtual Account issue + non-owner 403 + owner close
    const vaCreate = await apiJson(baseUrl, '/v1/virtual-accounts', {
      method: 'POST',
      token: bizToken,
      body: {
        financialAccountId: primaryWallet.id,
        accountHolderName: 'Suite Commerce Ltd',
        currency: primaryWallet.currency,
        countryCode: 'US',
      },
    });
    assert.equal(vaCreate.status, 201, JSON.stringify(vaCreate.data));
    const vaId = vaCreate.data.account.id;

    const vaCloseOther = await apiJson(baseUrl, `/v1/virtual-accounts/${vaId}/close`, {
      method: 'POST',
      token: otherToken,
    });
    assert.equal(vaCloseOther.status, 403);

    const vaCloseOwner = await apiJson(baseUrl, `/v1/virtual-accounts/${vaId}/close`, {
      method: 'POST',
      token: bizToken,
    });
    assert.equal(vaCloseOwner.status, 200);
    assert.equal(vaCloseOwner.data.account.status, 'CLOSED');

    // 2. Cards: Register cardholder -> Issue card -> Freeze -> Unfreeze -> Update limit -> Non-owner 403 -> Cancel
    const chRes = await apiJson(baseUrl, '/v1/issuing/cardholders', {
      method: 'POST',
      token: bizToken,
      body: {
        fullName: 'Suite Test Owner',
        email: `suite_biz_${unique}@example.com`,
        phone: '+233240001122',
        countryCode: 'US',
      },
    });
    assert.equal(chRes.status, 201, JSON.stringify(chRes.data));
    const cardholderId = chRes.data.cardholder.id;

    const cardRes = await apiJson(baseUrl, '/v1/issuing/cards', {
      method: 'POST',
      token: bizToken,
      body: {
        cardholderId,
        fundingAccountId: primaryWallet.id,
        cardType: 'VIRTUAL',
        brand: 'VISA',
        currency: primaryWallet.currency,
        spendingLimitMinor: '50000',
        spendingInterval: 'MONTHLY',
      },
    });
    assert.equal(cardRes.status, 201, JSON.stringify(cardRes.data));
    const cardId = cardRes.data.card.id;

    const freezeOther = await apiJson(baseUrl, `/v1/issuing/cards/${cardId}/status`, {
      method: 'PATCH',
      token: otherToken,
      body: { status: 'FROZEN' },
    });
    assert.equal(freezeOther.status, 403);

    const freezeRes = await apiJson(baseUrl, `/v1/issuing/cards/${cardId}/status`, {
      method: 'PATCH',
      token: bizToken,
      body: { status: 'FROZEN' },
    });
    assert.equal(freezeRes.status, 200);
    assert.equal(freezeRes.data.card.status, 'FROZEN');

    const unfreezeRes = await apiJson(baseUrl, `/v1/issuing/cards/${cardId}/status`, {
      method: 'PATCH',
      token: bizToken,
      body: { status: 'ACTIVE' },
    });
    assert.equal(unfreezeRes.status, 200);
    assert.equal(unfreezeRes.data.card.status, 'ACTIVE');

    const controlsRes = await apiJson(baseUrl, `/v1/issuing/cards/${cardId}/controls`, {
      method: 'PATCH',
      token: bizToken,
      body: { spendingLimitMinor: '120000' },
    });
    assert.equal(controlsRes.status, 200);
    assert.equal(controlsRes.data.card.spendingLimitMinor, '120000');

    const cancelRes = await apiJson(baseUrl, `/v1/issuing/cards/${cardId}/status`, {
      method: 'PATCH',
      token: bizToken,
      body: { status: 'CANCELLED' },
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.data.card.status, 'CANCELLED');

    // 3. Connected merchant -> Activate -> Execute Split (auto-provisions settlement wallet) -> Refund Split
    const caRes = await apiJson(baseUrl, '/v1/connected-accounts', {
      method: 'POST',
      token: bizToken,
      body: {
        displayName: 'Kumasi Artisan Store',
        email: `merchant_${unique}@example.com`,
        countryCode: 'GH',
        defaultCurrency: 'GHS',
        payoutSchedule: 'WEEKLY',
        platformFeeBps: 250,
      },
    });
    assert.equal(caRes.status, 201, JSON.stringify(caRes.data));
    const connectedAccountId = caRes.data.account.id;

    const actRes = await apiJson(baseUrl, `/v1/connected-accounts/${connectedAccountId}/status`, {
      method: 'PATCH',
      token: bizToken,
      body: { status: 'ACTIVE', kycStatus: 'VERIFIED' },
    });
    assert.equal(actRes.status, 200);
    assert.equal(actRes.data.account.status, 'ACTIVE');

    const splitRes = await apiJson(baseUrl, '/v1/marketplace/splits', {
      method: 'POST',
      token: bizToken,
      body: {
        currency: 'GHS',
        reference: `ORD-${unique}`,
        allocations: [{ connectedAccountId, grossShareMinor: '20000' }],
      },
    });
    assert.equal(splitRes.status, 201, JSON.stringify(splitRes.data));
    assert.equal(splitRes.data.split.status, 'SUCCEEDED');
    const splitId = splitRes.data.split.id;

    const refundRes = await apiJson(baseUrl, `/v1/marketplace/splits/${splitId}/refund`, {
      method: 'POST',
      token: bizToken,
      body: { currency: 'GHS', reason: 'Test split refund' },
    });
    assert.equal(refundRes.status, 200, JSON.stringify(refundRes.data));
    assert.equal(refundRes.data.split.status, 'REFUNDED');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
