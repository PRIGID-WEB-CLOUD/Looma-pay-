import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  buildOAuthCallbackUrl,
  computePkceS256Challenge,
  formatConnectMerchantId,
  hashOpaqueSecret,
  parseAndValidateOAuthScopes,
  parseBasicAuthCredentials,
  sanitizeOAuthRedirectUri,
  verifyOpaqueSecretHash,
  verifyPkceS256,
} from './connect';
import { LoomaPayPlatformService } from './platform';

test('connect primitives: merchant ID formatting, redirect URI sanitization, PKCE S256, Basic auth, opaque secret hashing', () => {
  const m1 = formatConnectMerchantId('biz_accra_roasters_01');
  const m2 = formatConnectMerchantId('biz_accra_roasters_01');
  assert.equal(m1, m2);
  assert.match(m1, /^lp_acct_[a-f0-9]{14}$/);

  assert.equal(
    sanitizeOAuthRedirectUri('https://partner.example.com/oauth/callback'),
    'https://partner.example.com/oauth/callback'
  );
  assert.equal(
    sanitizeOAuthRedirectUri('http://localhost:3000/business/api-keys?oauth_test=1'),
    'http://localhost:3000/business/api-keys?oauth_test=1'
  );
  assert.throws(() => sanitizeOAuthRedirectUri('http://evil.example.com/cb'), /HTTPS/i);
  assert.throws(() => sanitizeOAuthRedirectUri('javascript:alert(1)'), /HTTPS|valid/i);
  assert.throws(() => sanitizeOAuthRedirectUri('https://partner.example.com/cb#frag'), /fragment/i);

  const scopes = parseAndValidateOAuthScopes('account:read payments:write payments:read');
  assert.deepEqual(scopes, ['account:read', 'payments:write', 'payments:read']);
  assert.deepEqual(parseAndValidateOAuthScopes('read_write'), [
    'account:read',
    'payments:write',
    'payments:read',
    'refunds:write',
  ]);
  assert.deepEqual(
    parseAndValidateOAuthScopes('read_write', ['account:read', 'payments:write']),
    ['account:read', 'payments:write']
  );
  assert.deepEqual(parseAndValidateOAuthScopes('read_only'), ['account:read', 'payments:read']);
  assert.throws(() => parseAndValidateOAuthScopes('admin:root'), /Unsupported/i);
  assert.throws(
    () => parseAndValidateOAuthScopes('refunds:write', ['account:read']),
    /not permitted/i
  );

  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = computePkceS256Challenge(verifier);
  assert.equal(verifyPkceS256(verifier, challenge), true);
  assert.equal(verifyPkceS256(`${verifier}_wrong`, challenge), false);

  const callbackUrl = buildOAuthCallbackUrl('https://partner.example.com/cb?source=web', {
    code: 'lp_ac_123',
    state: 'st_xyz',
  });
  const parsedCb = new URL(callbackUrl);
  assert.equal(parsedCb.searchParams.get('source'), 'web');
  assert.equal(parsedCb.searchParams.get('code'), 'lp_ac_123');
  assert.equal(parsedCb.searchParams.get('state'), 'st_xyz');

  const basicHeader = `Basic ${Buffer.from('ca_test:lp_sec_test123', 'utf8').toString('base64')}`;
  assert.deepEqual(parseBasicAuthCredentials(basicHeader), {
    clientId: 'ca_test',
    clientSecret: 'lp_sec_test123',
  });
  assert.equal(parseBasicAuthCredentials('Bearer lp_sec_abc'), null);

  const hash = hashOpaqueSecret('lp_sec_supersecret');
  assert.equal(verifyOpaqueSecretHash('lp_sec_supersecret', hash), true);
  assert.equal(verifyOpaqueSecretHash('lp_sec_wrong', hash), false);
});

test('OAuth 2.0 Connect uses default Business API Secret Key + Connect ID (lp_acct_...) end-to-end with PKCE, scope enforcement, replay protection, and deauthorization', () => {
  const platform = new LoomaPayPlatformService({ seedDemoData: true });

  // Business owner issues a default API Key Set (Secret Key lp_sec_...) and registers an OAuth client (no separate OAuth secret)
  const businessAuth = platform.authenticateWithPassword('kwame.mensah@looma.com', 'LoomaDemo2026!');
  const biz = platform.getActiveBusiness(businessAuth.user.id);
  assert.ok(biz, 'Expected seeded business profile for Business Owner');

  const keyBundle = platform.runAsUser(businessAuth.user.id, () =>
    platform.createBusinessApiKeyPair({
      businessId: biz.id,
      label: 'Default Platform Key',
      scopes: ['checkout:write', 'payments:read'],
    })
  );
  const defaultSecretKey = keyBundle.secretKeyOnce;
  assert.match(defaultSecretKey, /^lp_sec_/);

  const redirectUri = 'https://marketplace.example.com/api/looma/callback';
  const created = platform.runAsUser(businessAuth.user.id, () =>
    platform.createOAuthConnectClient({
      businessId: biz.id,
      name: 'Accra Marketplace Connect',
      description: 'Multi-vendor storefront checkout connector',
      websiteUrl: 'https://marketplace.example.com',
      redirectUris: [redirectUri],
      allowedScopes: ['account:read', 'payments:write', 'payments:read'],
    })
  );

  assert.match(created.client.clientId, /^ca_lp_/);
  assert.equal('clientSecretOnce' in created, false);

  // Open-redirect protection: unregistered redirect_uri must fail
  assert.throws(
    () =>
      platform.validateOAuthAuthorizeRequest({
        clientId: created.client.clientId,
        redirectUri: 'https://attacker.example.com/steal',
        responseType: 'code',
      }),
    /does not match/i
  );

  // Personal user must be blocked from authorizing a Merchant Connect link
  const personalAuth = platform.authenticateWithPassword('esi.mansa@looma.com', 'LoomaDemo2026!');
  assert.throws(
    () =>
      platform.runAsUser(personalAuth.user.id, () =>
        platform.approveOAuthAuthorizeRequest({
          clientId: created.client.clientId,
          redirectUri,
          scope: 'account:read payments:write',
          state: 'st_personal_blocked',
        })
      ),
    /Business \/ Merchant account/i
  );

  // Business Owner approves with PKCE S256
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = computePkceS256Challenge(codeVerifier);

  const approved = platform.runAsUser(businessAuth.user.id, () =>
    platform.approveOAuthAuthorizeRequest({
      clientId: created.client.clientId,
      redirectUri,
      scope: 'account:read payments:write payments:read',
      state: 'st_connect_001',
      codeChallenge,
      codeChallengeMethod: 'S256',
    })
  );

  assert.match(approved.code, /^lp_ac_/);
  assert.match(approved.loomaMerchantId, /^lp_acct_/);
  const cbUrl = new URL(approved.redirectUrl);
  assert.equal(cbUrl.searchParams.get('code'), approved.code);
  assert.equal(cbUrl.searchParams.get('state'), 'st_connect_001');

  // Wrong PKCE verifier must fail before consuming the code
  assert.throws(
    () =>
      platform.exchangeOAuthToken({
        grantType: 'authorization_code',
        clientId: created.client.clientId,
        clientSecret: defaultSecretKey,
        code: approved.code,
        redirectUri,
        codeVerifier: 'wrong_verifier_value_that_fails_pkce_check_000000000',
      }),
    /PKCE/i
  );

  // Invalid API Secret Key must fail before consuming the code
  assert.throws(
    () =>
      platform.exchangeOAuthToken({
        grantType: 'authorization_code',
        clientId: created.client.clientId,
        clientSecret: 'lp_sec_invalid_key_0000',
        code: approved.code,
        redirectUri,
        codeVerifier,
      }),
    /Secret Key/i
  );

  // Valid exchange with default Business Secret Key returns Connect ID (lp_acct_...) without separate keys
  const connected = platform.exchangeOAuthToken({
    grantType: 'authorization_code',
    clientId: created.client.clientId,
    clientSecret: defaultSecretKey,
    code: approved.code,
    redirectUri,
    codeVerifier,
  });

  assert.equal(connected.connected, true);
  assert.equal(connected.auth_mode, 'default_api_key_with_connect_id');
  assert.equal(connected.looma_merchant_id, approved.loomaMerchantId);
  assert.equal(connected.connect_account_id, approved.loomaMerchantId);

  // Authenticate using Default Secret Key + Connect ID (Looma-Account) for granted scopes
  const connectAuth = platform.authenticateConnectMerchantWithApiKey({
    bearerSecretKey: defaultSecretKey,
    connectAccountId: connected.looma_merchant_id,
    clientId: created.client.clientId,
    requiredScopes: ['account:read', 'payments:write'],
  });
  assert.ok(connectAuth);
  assert.equal(connectAuth.authType, 'OAUTH_CONNECT');
  assert.equal(connectAuth.businessId, biz.id);
  assert.equal(connectAuth.loomaMerchantId, approved.loomaMerchantId);

  // Ungranted scope (refunds:write) must be rejected for this Connect client
  assert.throws(
    () =>
      platform.authenticateConnectMerchantWithApiKey({
        bearerSecretKey: defaultSecretKey,
        connectAccountId: connected.looma_merchant_id,
        clientId: created.client.clientId,
        requiredScopes: ['refunds:write'],
      }),
    /Insufficient OAuth scope/i
  );

  // Unconnected Connect ID must be rejected
  assert.throws(
    () =>
      platform.authenticateConnectMerchantWithApiKey({
        bearerSecretKey: defaultSecretKey,
        connectAccountId: 'lp_acct_00000000000000',
        requiredScopes: ['account:read'],
      }),
    /No active OAuth Connect authorization/i
  );

  const accountSummary = platform.getConnectedAccountSummary(connectAuth.businessId, connectAuth.scopes);
  assert.equal(accountSummary.looma_merchant_id, approved.loomaMerchantId);
  assert.equal(accountSummary.charges_enabled, true);

  // Initialize a payment gateway order using the connected merchant
  const initialized = platform.initializeGatewayPayment({
    businessId: connectAuth.businessId,
    amountMinor: 25000n,
    currency: 'GHS',
    email: 'buyer@marketplace.example.com',
    reference: 'ref_oauth_connect_test_1',
    callbackUrl: 'https://marketplace.example.com/order/complete',
    applicationFeeAmountMinor: 500n,
    connectedPlatformClientId: connectAuth.clientId,
  });
  assert.equal(initialized.reference, 'ref_oauth_connect_test_1');

  // Authorization code replay revokes the active connection (RFC 6749 §4.1.2)
  assert.throws(
    () =>
      platform.exchangeOAuthToken({
        grantType: 'authorization_code',
        clientId: created.client.clientId,
        clientSecret: defaultSecretKey,
        code: approved.code,
        redirectUri,
        codeVerifier,
      }),
    /already been used/i
  );
  assert.throws(
    () =>
      platform.authenticateConnectMerchantWithApiKey({
        bearerSecretKey: defaultSecretKey,
        connectAccountId: connected.looma_merchant_id,
        clientId: created.client.clientId,
        requiredScopes: ['account:read'],
      }),
    /No active OAuth Connect authorization/i
  );

  // Re-authorize and test platform-initiated deauthorization using default Secret Key
  const approved2 = platform.runAsUser(businessAuth.user.id, () =>
    platform.approveOAuthAuthorizeRequest({
      clientId: created.client.clientId,
      redirectUri,
      scope: 'account:read',
    })
  );
  const connected2 = platform.exchangeOAuthToken({
    grantType: 'authorization_code',
    clientId: created.client.clientId,
    clientSecret: defaultSecretKey,
    code: approved2.code,
    redirectUri,
  });
  assert.ok(
    platform.authenticateConnectMerchantWithApiKey({
      bearerSecretKey: defaultSecretKey,
      connectAccountId: connected2.looma_merchant_id,
      clientId: created.client.clientId,
      requiredScopes: ['account:read'],
    })
  );

  const deauth = platform.deauthorizeOAuthConnection({
    clientId: created.client.clientId,
    clientSecret: defaultSecretKey,
    loomaMerchantId: connected2.looma_merchant_id,
  });
  assert.equal(deauth.deauthorized, true);
  assert.throws(
    () =>
      platform.authenticateConnectMerchantWithApiKey({
        bearerSecretKey: defaultSecretKey,
        connectAccountId: connected2.looma_merchant_id,
        clientId: created.client.clientId,
        requiredScopes: ['account:read'],
      }),
    /No active OAuth Connect authorization/i
  );
});

test('OAuth 2.0 Connect Client full CRUD: create, read/list, update fields & scopes, pause/activate status, delete', () => {
  const platform = new LoomaPayPlatformService({ seedDemoData: true });
  const businessAuth = platform.authenticateWithPassword('kwame.mensah@looma.com', 'LoomaDemo2026!');
  const biz = platform.getActiveBusiness(businessAuth.user.id)!;

  // Create (no separate OAuth secret generated)
  const created = platform.runAsUser(businessAuth.user.id, () =>
    platform.createOAuthConnectClient({
      businessId: biz.id,
      name: 'Kumasi Retail POS',
      description: 'Initial description',
      websiteUrl: 'https://pos.kumasi.example.com',
      redirectUris: ['https://pos.kumasi.example.com/oauth/cb'],
      allowedScopes: ['account:read', 'payments:write'],
    })
  );

  // Read (list + single)
  const listed = platform.runAsUser(businessAuth.user.id, () =>
    platform.listOAuthConnectClients(biz.id)
  );
  assert.ok(listed.some((c) => c.clientId === created.client.clientId));
  const fetched = platform.runAsUser(businessAuth.user.id, () =>
    platform.getOAuthConnectClient(biz.id, created.client.clientId)
  );
  assert.equal(fetched?.name, 'Kumasi Retail POS');

  // Update metadata, redirect URIs, scopes, and disable client
  const updated = platform.runAsUser(businessAuth.user.id, () =>
    platform.updateOAuthConnectClient({
      businessId: biz.id,
      clientId: created.client.clientId,
      name: 'Kumasi Retail POS v2',
      description: 'Updated retail connector',
      redirectUris: [
        'https://pos.kumasi.example.com/oauth/cb',
        'https://pos.kumasi.example.com/oauth/cb2',
      ],
      allowedScopes: ['account:read', 'payments:write', 'refunds:write'],
      status: 'DISABLED',
    })
  );
  assert.equal(updated.name, 'Kumasi Retail POS v2');
  assert.equal(updated.status, 'DISABLED');
  assert.equal(updated.redirectUris.length, 2);
  assert.deepEqual(updated.allowedScopes, ['account:read', 'payments:write', 'refunds:write']);

  // Disabled client cannot start OAuth authorization
  assert.throws(
    () =>
      platform.validateOAuthAuthorizeRequest({
        clientId: created.client.clientId,
        redirectUri: 'https://pos.kumasi.example.com/oauth/cb2',
        responseType: 'code',
      }),
    /inactive/i
  );

  // Re-activate and verify authorization works with newly added redirect URI & scope
  const reactivated = platform.runAsUser(businessAuth.user.id, () =>
    platform.updateOAuthConnectClient({
      businessId: biz.id,
      clientId: created.client.clientId,
      status: 'ACTIVE',
    })
  );
  assert.equal(reactivated.status, 'ACTIVE');
  const validated = platform.validateOAuthAuthorizeRequest({
    clientId: created.client.clientId,
    redirectUri: 'https://pos.kumasi.example.com/oauth/cb2',
    responseType: 'code',
    scope: 'account:read refunds:write',
  });
  assert.equal(validated.client.name, 'Kumasi Retail POS v2');

  // Delete client and verify it is removed
  platform.runAsUser(businessAuth.user.id, () =>
    platform.deleteOAuthConnectClient({
      businessId: biz.id,
      clientId: created.client.clientId,
    })
  );
  const afterDelete = platform.runAsUser(businessAuth.user.id, () =>
    platform.getOAuthConnectClient(biz.id, created.client.clientId)
  );
  assert.equal(afterDelete, undefined);

  // Owner can also update and delete its verified seeded client (ca_looma_commerce_live)
  const seededUpdated = platform.runAsUser(businessAuth.user.id, () =>
    platform.updateOAuthConnectClient({
      businessId: biz.id,
      clientId: 'ca_looma_commerce_live',
      name: 'Looma Commerce Updated',
    })
  );
  assert.equal(seededUpdated.name, 'Looma Commerce Updated');

  // A different business cannot update or delete another business's OAuth client
  const otherAuth = platform.registerAccount({
    fullName: 'Ama Other',
    email: 'ama.other.connect@example.com',
    password: 'Password123!',
    accountType: 'BUSINESS',
    businessName: 'Other Storefront Ltd',
    industry: 'Retail & Commerce',
    annualRevenue: '$10,000–$49,999',
    employeeCount: '2–5',
  });
  const otherBizId = otherAuth.business!.id;
  assert.throws(
    () =>
      platform.runAsUser(otherAuth.user.id, () =>
        platform.updateOAuthConnectClient({
          businessId: otherBizId,
          clientId: 'ca_looma_commerce_live',
          name: 'Hijacked Client',
        })
      ),
    /not found/i
  );
  assert.throws(
    () =>
      platform.runAsUser(otherAuth.user.id, () =>
        platform.deleteOAuthConnectClient({
          businessId: otherBizId,
          clientId: 'ca_looma_commerce_live',
        })
      ),
    /not found/i
  );

  // Original owner can delete ca_looma_commerce_live cleanly
  platform.runAsUser(businessAuth.user.id, () =>
    platform.deleteOAuthConnectClient({
      businessId: biz.id,
      clientId: 'ca_looma_commerce_live',
    })
  );
  assert.equal(
    platform.runAsUser(businessAuth.user.id, () =>
      platform.getOAuthConnectClient(biz.id, 'ca_looma_commerce_live')
    ),
    undefined
  );
});
