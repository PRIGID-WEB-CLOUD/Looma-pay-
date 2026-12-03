import test from 'node:test';
import assert from 'node:assert/strict';
import { LoomaPayPlatformService } from './platform';
import { getPersistenceStatus } from '../db/persistence';

test('PERSISTENCE: default service starts with zero dummy data and exportState -> hydrateState preserves real accounts, API keys, and OAuth Connect', () => {
  const source = new LoomaPayPlatformService();
  const initialState = source.exportState();
  assert.equal(initialState.users.length, 0);
  assert.equal(initialState.businesses.length, 0);
  assert.equal(initialState.accounts.length, 0);
  assert.equal(initialState.transactions.length, 0);
  assert.equal(initialState.apiKeys.length, 0);
  assert.equal(initialState.oauthClients.length, 0);
  assert.equal(initialState.ledger.entries.length, 0);
  for (const la of source.ledger.listAccounts()) {
    const bal = source.ledger.getAccountBalance(la.id);
    assert.equal(bal.postedBalanceMinor, 0n);
    assert.equal(bal.availableBalanceMinor, 0n);
    assert.equal(bal.totalDebitsMinor, 0n);
    assert.equal(bal.totalCreditsMinor, 0n);
  }

  // Register a real Business Owner and perform mutations
  const ownerAuth = source.registerAccount({
    accountType: 'BUSINESS',
    fullName: 'Ama Business',
    email: 'ama.business@example.com',
    password: 'StrongPassword123!',
    defaultCurrency: 'USD',
    businessName: 'Northstar Exports Ltd',
    industry: 'Retail & Commerce',
    annualRevenue: '$500,000–$999,999',
    employeeCount: '11–50',
  });
  const biz = source.getActiveBusiness(ownerAuth.user.id)!;
  assert.equal(biz.payoutDestinationBank, '');
  assert.equal(biz.payoutDestinationAccountMasked, '');
  assert.equal(ownerAuth.user.phone, '');
  const initialBizSnapshot = source.runAsUser(ownerAuth.user.id, () =>
    source.getFullPlatformSnapshot({ scopeForUser: true })
  );
  assert.equal(initialBizSnapshot.accounts[0]?.balance.postedMinor, '0');
  assert.equal(initialBizSnapshot.accounts[0]?.balance.availableMinor, '0');
  assert.equal(initialBizSnapshot.accounts[0]?.balance.formattedAvailable, '$0.00');

  const keyBundle = source.runAsUser(ownerAuth.user.id, () =>
    source.createBusinessApiKeyPair({
      businessId: biz.id,
      label: 'Persisted Production Key',
      scopes: ['checkout:write', 'payments:read'],
    })
  );

  const oauthClient = source.runAsUser(ownerAuth.user.id, () =>
    source.createOAuthConnectClient({
      businessId: biz.id,
      name: 'Persisted Connect Partner',
      redirectUris: ['https://partner.example.com/oauth/callback'],
      allowedScopes: ['account:read', 'payments:write', 'payments:read'],
    })
  );

  // Register a new personal user & verify account balance survives round-trip
  const newUser = source.registerAccount({
    accountType: 'PERSONAL',
    fullName: 'Kofi Persist',
    email: 'kofi.persist@example.com',
    password: 'StrongPassword123!',
    defaultCurrency: 'USD',
  });
  const personalAcct = source.runAsUser(newUser.user.id, () =>
    source.getFullPlatformSnapshot({ scopeForUser: true }).accounts.find((a) => a.currency === 'USD')
  );
  assert.ok(personalAcct, 'Expected newly registered personal USD account');

  source.runAsUser(newUser.user.id, () =>
    source.postDepositInternal({
      accountId: personalAcct.id,
      amountMinor: 12550n,
      currency: 'USD',
      channel: 'LOOMA_DEPOSIT',
      description: 'Persisted deposit check',
      idempotencyKey: 'dep-persist-roundtrip-1',
    })
  );

  // Simulate JSONB serialization into PostgreSQL and hydration into a fresh instance
  const exportedJson = JSON.stringify(source.exportState());
  const parsed = JSON.parse(exportedJson);

  const restored = new LoomaPayPlatformService();
  restored.hydrateState(parsed);

  // Verify double-entry ledger integrity & exact BigInt balance reconstruction
  const integrity = restored.ledger.verifyLedgerIntegrity();
  assert.equal(integrity.valid, true);
  assert.equal(
    restored.ledger.getAccountBalance(personalAcct.ledgerAccountId).postedBalanceMinor,
    12550n
  );

  // Verify registered user login & business API key verification after restart
  const restoredLogin = restored.authenticateWithPassword('kofi.persist@example.com', 'StrongPassword123!');
  assert.equal(restoredLogin.user.id, newUser.user.id);

  const verifiedKey = restored.authenticateThirdPartyApiKey(keyBundle.secretKeyOnce, 'SECRET');
  assert.ok(verifiedKey);
  assert.equal(verifiedKey.businessId, biz.id);

  // Verify OAuth Connect client survived round-trip
  const restoredClient = restored.runAsUser(ownerAuth.user.id, () =>
    restored.getOAuthConnectClient(biz.id, oauthClient.client.clientId)
  );
  assert.equal(restoredClient?.name, 'Persisted Connect Partner');
});

test('PERSISTENCE: getPersistenceStatus reports memory when DATABASE_URL is unset and postgres when set', () => {
  const prev = process.env.DATABASE_URL;
  try {
    delete process.env.DATABASE_URL;
    assert.deepEqual(getPersistenceStatus(), {
      backend: 'memory',
      configured: false,
      ready: true,
    });

    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/looma_pay';
    const status = getPersistenceStatus();
    assert.equal(status.backend, 'postgres');
    assert.equal(status.configured, true);
  } finally {
    if (prev === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = prev;
    }
  }
});
