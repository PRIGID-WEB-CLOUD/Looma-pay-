import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { AdminAuthError, LoomaPayPlatformService, loomaPayPlatform } from './platform';
import { createLoomaPayApp } from '../app';

async function startTestServer(connectorEnv?: Record<string, string | undefined>) {
  const app = createLoomaPayApp({ autoPersist: false, connectorEnv });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral test port.');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

test('LoomaPayPlatformService: initial admin bootstrap locks after first Super Auditor and blocks non-admin login', () => {
  const platform = new LoomaPayPlatformService({ seedDemoData: false });

  assert.equal(platform.hasConfiguredAdminAccount(), false);

  const personal = platform.registerAccount({
    accountType: 'PERSONAL',
    fullName: 'Esi Mensah',
    email: 'esi.customer@example.com',
    password: 'CustomerPassword#2026',
    countryCode: 'GH',
    defaultCurrency: 'GHS',
  });
  assert.equal(personal.user.adminRole, 'NONE');
  assert.equal(platform.hasConfiguredAdminAccount(), false);

  assert.throws(
    () =>
      platform.bootstrapInitialAdminAccount({
        fullName: 'Short Pass',
        email: 'admin@looma.com',
        password: 'short',
      }),
    (err: unknown) => err instanceof AdminAuthError && err.statusCode === 400
  );

  const bootstrapped = platform.bootstrapInitialAdminAccount({
    fullName: 'Ama Compliance',
    email: 'ama.admin@looma.com',
    password: 'AdminStrongPassword#2026',
    countryCode: 'GH',
  });

  assert.equal(bootstrapped.user.adminRole, 'SUPER_AUDITOR');
  assert.ok(bootstrapped.token.length > 20);
  assert.equal(platform.hasConfiguredAdminAccount(), true);

  assert.throws(
    () =>
      platform.bootstrapInitialAdminAccount({
        fullName: 'Second Admin',
        email: 'second.admin@looma.com',
        password: 'AnotherStrongPassword#2026',
      }),
    (err: unknown) => err instanceof AdminAuthError && err.statusCode === 409
  );

  assert.throws(
    () => platform.authenticateAdminWithPassword('esi.customer@example.com', 'CustomerPassword#2026'),
    (err: unknown) => err instanceof AdminAuthError && err.statusCode === 403
  );

  assert.throws(
    () => platform.authenticateAdminWithPassword('ama.admin@looma.com', 'WrongPassword#2026'),
    (err: unknown) => err instanceof AdminAuthError && err.statusCode === 401
  );

  const signedIn = platform.authenticateAdminWithPassword(
    'ama.admin@looma.com',
    'AdminStrongPassword#2026'
  );
  assert.equal(signedIn.user.id, bootstrapped.user.id);
  assert.equal(signedIn.user.adminRole, 'SUPER_AUDITOR');
});

test('HTTP Admin Auth endpoints: bootstrap, status, login rejection for non-admin, and session access', async () => {
  const backup = loomaPayPlatform.exportState();
  const cleanPlatform = new LoomaPayPlatformService({ seedDemoData: false });
  loomaPayPlatform.hydrateState(cleanPlatform.exportState());

  const srv = await startTestServer({ LOOMA_ADMIN_PASSCODE: '' });
  try {
    // Register a regular Personal user first
    const regRes = await fetch(`${srv.baseUrl}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountType: 'PERSONAL',
        fullName: 'Regular User',
        email: 'regular.user@example.com',
        password: 'UserPassword#2026',
        countryCode: 'US',
        defaultCurrency: 'USD',
      }),
    });
    assert.equal(regRes.status, 201);

    // Status should report no admin configured yet
    const statusBeforeRes = await fetch(`${srv.baseUrl}/v1/admin/auth/status`);
    assert.equal(statusBeforeRes.status, 200);
    const statusBefore = await statusBeforeRes.json();
    assert.equal(statusBefore.hasAdminAccount, false);
    assert.equal(statusBefore.passcodeRequired, false);

    // Bootstrap first administrator
    const bootRes = await fetch(`${srv.baseUrl}/v1/admin/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        fullName: 'Chief Auditor',
        email: 'auditor@loomapay.test',
        password: 'SuperAuditorPassword#2026',
        countryCode: 'US',
      }),
    });
    assert.equal(bootRes.status, 201);
    const bootCookie = bootRes.headers.get('set-cookie') || '';
    assert.match(bootCookie, /looma_session=/);
    const bootData = await bootRes.json();
    assert.equal(bootData.user.adminRole, 'SUPER_AUDITOR');
    assert.equal(bootData.snapshot.activePermissions.canAccessAdmin, true);

    // Status now reports admin exists
    const statusAfterRes = await fetch(`${srv.baseUrl}/v1/admin/auth/status`);
    const statusAfter = await statusAfterRes.json();
    assert.equal(statusAfter.hasAdminAccount, true);

    // Second bootstrap is locked with 409 Conflict
    const secondBootRes = await fetch(`${srv.baseUrl}/v1/admin/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        fullName: 'Rogue Admin',
        email: 'rogue@loomapay.test',
        password: 'SuperAuditorPassword#2026',
      }),
    });
    assert.equal(secondBootRes.status, 409);

    // Regular user cannot log in through /v1/admin/auth/login
    const nonAdminLoginRes = await fetch(`${srv.baseUrl}/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        email: 'regular.user@example.com',
        password: 'UserPassword#2026',
      }),
    });
    assert.equal(nonAdminLoginRes.status, 403);

    // Wrong password returns 401
    const wrongPassRes = await fetch(`${srv.baseUrl}/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        email: 'auditor@loomapay.test',
        password: 'IncorrectPassword#2026',
      }),
    });
    assert.equal(wrongPassRes.status, 401);

    // Valid Admin login returns 200 and grants access to protected /v1/admin/ledger
    const adminLoginRes = await fetch(`${srv.baseUrl}/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        email: 'auditor@loomapay.test',
        password: 'SuperAuditorPassword#2026',
      }),
    });
    assert.equal(adminLoginRes.status, 200);
    const adminLoginData = await adminLoginRes.json();
    assert.ok(adminLoginData.token);

    const ledgerRes = await fetch(`${srv.baseUrl}/v1/admin/ledger`, {
      headers: { Authorization: `Bearer ${adminLoginData.token}` },
    });
    assert.equal(ledgerRes.status, 200);
  } finally {
    await srv.close();
    loomaPayPlatform.hydrateState(backup);
  }
});

test('HTTP Admin Auth endpoints enforce optional LOOMA_ADMIN_PASSCODE via timing-safe verification', async () => {
  const backup = loomaPayPlatform.exportState();
  const cleanPlatform = new LoomaPayPlatformService({ seedDemoData: false });
  loomaPayPlatform.hydrateState(cleanPlatform.exportState());

  const srv = await startTestServer({ LOOMA_ADMIN_PASSCODE: 'test-gate-passcode-991' });
  try {
    const statusRes = await fetch(`${srv.baseUrl}/v1/admin/auth/status`);
    const statusData = await statusRes.json();
    assert.equal(statusData.hasAdminAccount, false);
    assert.equal(statusData.passcodeRequired, true);

    const missingPasscodeRes = await fetch(`${srv.baseUrl}/v1/admin/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        fullName: 'Passcode Admin',
        email: 'passcode.admin@loomapay.test',
        password: 'SuperAuditorPassword#2026',
      }),
    });
    assert.equal(missingPasscodeRes.status, 401);

    const validBootRes = await fetch(`${srv.baseUrl}/v1/admin/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        fullName: 'Passcode Admin',
        email: 'passcode.admin@loomapay.test',
        password: 'SuperAuditorPassword#2026',
        adminPasscode: 'test-gate-passcode-991',
      }),
    });
    assert.equal(validBootRes.status, 201);

    const wrongLoginPasscode = await fetch(`${srv.baseUrl}/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        email: 'passcode.admin@loomapay.test',
        password: 'SuperAuditorPassword#2026',
        adminPasscode: 'wrong-passcode',
      }),
    });
    assert.equal(wrongLoginPasscode.status, 401);

    const validLogin = await fetch(`${srv.baseUrl}/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        email: 'passcode.admin@loomapay.test',
        password: 'SuperAuditorPassword#2026',
        adminPasscode: 'test-gate-passcode-991',
      }),
    });
    assert.equal(validLogin.status, 200);
  } finally {
    await srv.close();
    loomaPayPlatform.hydrateState(backup);
  }
});
