import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { LoomaPayPlatformService, loomaPayPlatform } from './platform';
import { createLoomaPayApp } from '../app';

test('deletePaymentIntent supports open and expired API checkout sessions while protecting settled/default checkouts', () => {
  const service = new LoomaPayPlatformService();
  const reg = service.registerAccount({
    accountType: 'BUSINESS',
    fullName: 'Kofi Mensah',
    email: 'kofi@testmerchant.example',
    password: 'StrongPassword2026!',
    defaultCurrency: 'GHS',
    businessName: 'Test Merchant Ltd',
    industry: 'Retail & Commerce',
    annualRevenue: '$50,000–$99,999',
    employeeCount: '2–5',
  });

  service.runAsUser(reg.user.id, () => {
    const snap = service.getFullPlatformSnapshot({ scopeForUser: true });
    const biz = snap.businesses[0];
    assert.ok(biz);

    const openSession = service.createDeveloperCheckoutForm({
      businessId: biz.id,
      amountMinor: 15000n,
      currency: 'GHS',
      orderReference: 'ORD-OPEN-01',
      description: 'Open API session',
    });
    assert.equal(openSession.status, 'REQUIRES_ACTION');
    service.deletePaymentIntent(openSession.id);
    assert.equal(service.getPaymentIntentById(openSession.id), undefined);

    const expiredSession = service.createDeveloperCheckoutForm({
      businessId: biz.id,
      amountMinor: 18000n,
      currency: 'GHS',
      orderReference: 'ORD-EXP-01',
      description: 'Expired API session',
    });
    service.expirePaymentIntent(expiredSession.id);
    assert.equal(service.getPaymentIntentById(expiredSession.id)?.status, 'EXPIRED');
    service.deletePaymentIntent(expiredSession.id);
    assert.equal(service.getPaymentIntentById(expiredSession.id), undefined);

    const paidSession = service.createDeveloperCheckoutForm({
      businessId: biz.id,
      amountMinor: 12000n,
      currency: 'GHS',
      orderReference: 'ORD-PAID-01',
      description: 'Paid API session',
    });
    service.confirmPaymentIntent({
      paymentIntentId: paidSession.id,
      paymentMethod: 'MTN_MOMO_GH',
      payerIdentifier: '0244112233',
    });
    assert.throws(() => service.deletePaymentIntent(paidSession.id), /cannot be deleted/i);
  });
});

test('HTTP DELETE routes for payment-intents, developer checkout-sessions, apps, and unknown /v1 endpoints always return JSON', async () => {
  const prevSnapshot = loomaPayPlatform.exportState();
  const app = createLoomaPayApp({ autoPersist: false });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Register a fresh Business Owner
    const regRes = await fetch(`${baseUrl}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountType: 'BUSINESS',
        fullName: 'Ama Boateng',
        email: `ama_${Date.now()}@teststore.example`,
        password: 'StrongPassword2026!',
        defaultCurrency: 'GHS',
        businessName: 'Test Storefront Co',
        industry: 'Retail & Commerce',
        annualRevenue: '$50,000–$99,999',
        employeeCount: '2–5',
      }),
    });
    assert.equal(regRes.status, 201);
    const regJson = (await regRes.json()) as { token: string; snapshot: any };
    const authHeaders = {
      Authorization: `Bearer ${regJson.token}`,
      'Content-Type': 'application/json',
    };

    const bizId = regJson.snapshot.businesses[0].id as string;
    const keyRes = await fetch(`${baseUrl}/v1/businesses/${bizId}/api-keys`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ label: 'Integration Test Key' }),
    });
    assert.equal(keyRes.status, 201);
    const keyJson = (await keyRes.json()) as { secretKeyOnce: string };
    assert.ok(keyJson.secretKeyOnce);

    // Provision a storefront app to verify /v1/developers/apps/:id PATCH & DELETE
    const appRes = await fetch(`${baseUrl}/v1/developers/apps`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ name: 'Test Store', description: 'Integration storefront' }),
    });
    assert.equal(appRes.status, 201);
    const appJson = (await appRes.json()) as { app: { id: string } };

    // Create two API-generated checkout sessions via Secret Key
    const createSess = async (ref: string) => {
      const res = await fetch(`${baseUrl}/v1/developer/checkout-sessions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${keyJson.secretKeyOnce}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amountDisplay: '50.00',
          currency: 'GHS',
          orderReference: ref,
          description: `Session ${ref}`,
        }),
      });
      assert.equal(res.status, 201);
      return (await res.json()) as { sessionId: string };
    };

    const s1 = await createSess('ORD-HTTP-01');
    const s2 = await createSess('ORD-HTTP-02');

    // Expire s1 then delete via dashboard endpoint /v1/payment-intents/:id
    const expRes = await fetch(`${baseUrl}/v1/payment-intents/${s1.sessionId}/expire`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(expRes.status, 200);

    const delDashboardRes = await fetch(`${baseUrl}/v1/payment-intents/${s1.sessionId}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    assert.equal(delDashboardRes.status, 200);
    assert.match(delDashboardRes.headers.get('content-type') || '', /application\/json/);
    const delDashboardJson = (await delDashboardRes.json()) as { deleted: boolean };
    assert.equal(delDashboardJson.deleted, true);

    // Delete s2 via secret-key developer endpoint /v1/developer/checkout-sessions/:id
    const delDevRes = await fetch(`${baseUrl}/v1/developer/checkout-sessions/${s2.sessionId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${keyJson.secretKeyOnce}` },
    });
    assert.equal(delDevRes.status, 200);
    assert.match(delDevRes.headers.get('content-type') || '', /application\/json/);
    const delDevJson = (await delDevRes.json()) as { deleted: boolean; sessionId: string };
    assert.equal(delDevJson.deleted, true);
    assert.equal(delDevJson.sessionId, s2.sessionId);

    // PATCH and DELETE /v1/developers/apps/:id return JSON
    const patchAppRes = await fetch(`${baseUrl}/v1/developers/apps/${appJson.app.id}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ name: 'Renamed Store' }),
    });
    assert.equal(patchAppRes.status, 200);
    const delAppRes = await fetch(`${baseUrl}/v1/developers/apps/${appJson.app.id}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    assert.equal(delAppRes.status, 200);

    // Unmatched /v1/* route returns JSON 404 (never HTML)
    const missingRes = await fetch(`${baseUrl}/v1/nonexistent-endpoint-check`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    assert.equal(missingRes.status, 404);
    assert.match(missingRes.headers.get('content-type') || '', /application\/json/);
    const missingJson = (await missingRes.json()) as { error: string };
    assert.match(missingJson.error, /not found/i);
  } finally {
    loomaPayPlatform.hydrateState(prevSnapshot);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
