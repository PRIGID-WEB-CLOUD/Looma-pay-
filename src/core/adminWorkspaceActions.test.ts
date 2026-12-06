import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { LoomaPayPlatformService, loomaPayPlatform } from './platform';
import { createLoomaPayApp } from '../app';

async function startTestServer() {
  const app = createLoomaPayApp({ autoPersist: false, connectorEnv: { LOOMA_ADMIN_PASSCODE: '' } });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral test port.');
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

test('Admin HTTP governance routes: RBAC guards, user/merchant controls, payout approve/reject, risk alert, market persistence, and Rule #9', async () => {
  const backup = loomaPayPlatform.exportState();
  const seeded = new LoomaPayPlatformService({ seedDemoData: true });
  loomaPayPlatform.hydrateState(seeded.exportState());

  const srv = await startTestServer();
  try {
    // 1. Register a regular user (non-admin) & verify 401 unauthenticated / 403 non-admin guards
    const regUserRes = await fetch(`${srv.baseUrl}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountType: 'PERSONAL',
        fullName: 'Kofi Regular',
        email: 'kofi.regular@example.com',
        password: 'UserStrongPassword#2026',
        countryCode: 'GH',
        defaultCurrency: 'GHS',
      }),
    });
    assert.equal(regUserRes.status, 201);
    const regUserData = await regUserRes.json();
    const userToken = regUserData.token;
    assert.ok(userToken);

    const unauthRisk = await fetch(`${srv.baseUrl}/v1/admin/risk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        subjectType: 'USER',
        subjectId: regUserData.user.id,
        ruleCode: 'TEST_RULE',
        severity: 'HIGH',
        summary: 'Should fail unauthenticated',
      }),
    });
    assert.equal(unauthRisk.status, 401);

    const nonAdminRole = await fetch(`${srv.baseUrl}/v1/admin/users/${regUserData.user.id}/role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ adminRole: 'SUPER_AUDITOR' }),
    });
    assert.equal(nonAdminRole.status, 403);

    // 2. Obtain Super Auditor admin session for seeded SUPER_AUDITOR (usr_kwame_mensah_01)
    const adminToken = loomaPayPlatform.createSessionForUser('usr_kwame_mensah_01');
    const adminHeaders = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      Authorization: `Bearer ${adminToken}`,
    };

    const sessionRes = await fetch(`${srv.baseUrl}/v1/auth/session`, { headers: adminHeaders });
    assert.equal(sessionRes.status, 200);
    const sessionData = await sessionRes.json();
    assert.equal(sessionData.user.id, 'usr_kwame_mensah_01');
    assert.equal(sessionData.user.adminRole, 'SUPER_AUDITOR');
    const adminUser = sessionData.user;
    const adminSnapshot = sessionData.snapshot;

    // Confirm bootstrap is locked once an active admin exists
    const dupBootRes = await fetch(`${srv.baseUrl}/v1/admin/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        fullName: 'Duplicate Bootstrap',
        email: 'dup.admin@loomapay.test',
        password: 'SuperAuditorPassword#2026',
        countryCode: 'GH',
      }),
    });
    assert.equal(dupBootRes.status, 409);

    // 3. Create Risk Alert
    const createRiskRes = await fetch(`${srv.baseUrl}/v1/admin/risk`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        subjectType: 'USER',
        subjectId: regUserData.user.id,
        ruleCode: 'MANUAL_VELOCITY_CHECK',
        severity: 'HIGH',
        summary: 'Manual AML escalation triggered during unit test verification',
      }),
    });
    assert.equal(createRiskRes.status, 201);
    const createRiskData = await createRiskRes.json();
    assert.equal(createRiskData.alert.status, 'OPEN');
    assert.equal(createRiskData.alert.ruleCode, 'MANUAL_VELOCITY_CHECK');

    // 4. Update User Admin Role & Status (and verify self-demotion & self-suspension blocks)
    const selfDemoteRes = await fetch(`${srv.baseUrl}/v1/admin/users/${adminUser.id}/role`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ adminRole: 'NONE' }),
    });
    assert.equal(selfDemoteRes.status, 400);

    const selfSuspendRes = await fetch(`${srv.baseUrl}/v1/admin/users/${adminUser.id}/status`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'SUSPENDED' }),
    });
    assert.equal(selfSuspendRes.status, 400);

    const promoteRes = await fetch(`${srv.baseUrl}/v1/admin/users/${regUserData.user.id}/role`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ adminRole: 'ADMIN_FINANCE' }),
    });
    assert.equal(promoteRes.status, 200);
    const promoteData = await promoteRes.json();
    assert.equal(promoteData.user.adminRole, 'ADMIN_FINANCE');

    const restrictUserRes = await fetch(`${srv.baseUrl}/v1/admin/users/${regUserData.user.id}/status`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'RESTRICTED' }),
    });
    assert.equal(restrictUserRes.status, 200);
    const restrictUserData = await restrictUserRes.json();
    assert.equal(restrictUserData.user.status, 'RESTRICTED');

    // 5. Update Merchant status & payoutDestinationVerified
    const merchant = adminSnapshot.businesses[0];
    assert.ok(merchant);
    const merchRes = await fetch(`${srv.baseUrl}/v1/admin/merchants/${merchant.id}/status`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'ACTIVE', payoutDestinationVerified: false }),
    });
    assert.equal(merchRes.status, 200);
    const merchData = await merchRes.json();
    assert.equal(merchData.merchant.payoutDestinationVerified, false);

    const merchRestoreRes = await fetch(`${srv.baseUrl}/v1/admin/merchants/${merchant.id}/status`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'ACTIVE', payoutDestinationVerified: true }),
    });
    assert.equal(merchRestoreRes.status, 200);

    // 6. Payout Dual Approval Decision: APPROVE seeded pending payout
    const pendingPayout = adminSnapshot.payouts.find(
      (p: any) => p.status === 'PENDING_APPROVAL'
    );
    assert.ok(pendingPayout, 'Expected seeded PENDING_APPROVAL payout');
    const approvePayoutRes = await fetch(
      `${srv.baseUrl}/v1/admin/payouts/${pendingPayout.id}/decision`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ decision: 'APPROVE' }),
      }
    );
    assert.equal(approvePayoutRes.status, 200);
    const approvePayoutData = await approvePayoutRes.json();
    assert.equal(approvePayoutData.payout.approvalStatus, 'APPROVED');
    assert.equal(approvePayoutData.payout.status, 'SUCCEEDED');
    assert.equal(approvePayoutData.snapshot.ledgerIntegrity.valid, true);

    // Initiate a second dual-approval payout and REJECT it cleanly
    const bizSnap = loomaPayPlatform.getFullPlatformSnapshot({ scopeForUser: false });
    const merchantInitiatorId =
      merchant.members?.find((m: any) => m.role === 'FINANCE_STAFF' || m.role === 'OWNER')?.userId ||
      merchant.ownerUserId;
    assert.ok(merchantInitiatorId);
    const sourceAcc = bizSnap.accounts.find(
      (a) => a.ownerId === merchant.id && a.currency === 'GHS'
    );
    assert.ok(sourceAcc);
    const secondPayout = loomaPayPlatform.runAsUser(merchantInitiatorId, () =>
      loomaPayPlatform.initiatePayout({
        sourceAccountId: sourceAcc.id,
        destinationType: 'BANK_ACCOUNT',
        destinationProvider: 'GCB_GH',
        destinationAccountMasked: '****8899',
        destinationName: 'Accra Supplier Co',
        amountMinor: 600000n, // exceeds dualApprovalThresholdMinor (500000n)
      })
    );
    assert.equal(secondPayout.status, 'PENDING_APPROVAL');

    const rejectPayoutRes = await fetch(
      `${srv.baseUrl}/v1/admin/payouts/${secondPayout.id}/decision`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ decision: 'REJECT', reason: 'Invoice mismatch' }),
      }
    );
    assert.equal(rejectPayoutRes.status, 200);
    const rejectPayoutData = await rejectPayoutRes.json();
    assert.equal(rejectPayoutData.payout.approvalStatus, 'REJECTED');
    assert.equal(rejectPayoutData.payout.status, 'CANCELLED');

    // 7. Market config update + serialization preservation
    const marketInvalidRes = await fetch(`${srv.baseUrl}/v1/admin/markets/NG`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        launchStatus: 'CORRIDOR_BETA',
        singleTxLimitMinor: '50000',
        dailyLimitMinor: '10000',
      }),
    });
    assert.equal(marketInvalidRes.status, 400);

    const marketValidRes = await fetch(`${srv.baseUrl}/v1/admin/markets/NG`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        launchStatus: 'CORRIDOR_BETA',
        singleTxLimitMinor: '250000',
        dailyLimitMinor: '1000000',
      }),
    });
    assert.equal(marketValidRes.status, 200);
    const marketValidData = await marketValidRes.json();
    assert.equal(marketValidData.market.launchStatus, 'CORRIDOR_BETA');
    assert.equal(marketValidData.market.singleTxLimitMinor, '250000');

    // Verify marketOverrides survive exportState -> hydrateState roundtrip
    const exported = loomaPayPlatform.exportState();
    const rehydrated = new LoomaPayPlatformService({ seedDemoData: false });
    rehydrated.hydrateState(exported);
    const rehydratedSnap = rehydrated.getFullPlatformSnapshot({ scopeForUser: false });
    const ngMarket = rehydratedSnap.countries.find((c) => c.countryCode === 'NG');
    assert.equal(ngMarket?.launchStatus, 'CORRIDOR_BETA');
    assert.equal(ngMarket?.singleTxLimitMinor, '250000');
    assert.equal(ngMarket?.dailyLimitMinor, '1000000');

    // 8. Rule #9 direct posted balance edit remains rejected
    const rule9Res = await fetch(`${srv.baseUrl}/v1/admin/accounts/${sourceAcc.id}/edit-balance`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ postedMinor: '99999999' }),
    });
    assert.equal(rule9Res.status, 200);
    const rule9Data = await rule9Res.json();
    assert.equal(rule9Data.rejected, true);
    assert.equal(rule9Data.policyCode, 'RULE_9_IMMUTABLE_POSTED_BALANCE');
  } finally {
    await srv.close();
    loomaPayPlatform.hydrateState(backup);
  }
});
