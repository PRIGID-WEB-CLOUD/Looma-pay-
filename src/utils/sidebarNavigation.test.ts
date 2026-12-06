import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORKSPACE_SIDEBAR_CONFIG,
  getAllWorkspaceSidebarPaths,
  groupSidebarItemsBySection,
} from './sidebarNavigation';

test('personal sidebar places core overview & balances before money movement, suite, and account settings', () => {
  const labels = WORKSPACE_SIDEBAR_CONFIG.personal.items.map((item) => item.label);
  assert.deepEqual(labels, [
    'Home',
    'Accounts',
    'Activity',
    'Add Money',
    'Send Money',
    'Bank Transfer',
    'Request Money',
    'Recurring Bills',
    'Platform Suite',
    'Verification (KYC)',
    'Security',
    'Settings',
  ]);
  const suiteChildren = WORKSPACE_SIDEBAR_CONFIG.personal.items
    .find((item) => item.label === 'Platform Suite')
    ?.children?.map((c) => c.label);
  assert.deepEqual(suiteChildren, ['Virtual Accounts', 'Cards', 'FX', 'Beneficiaries']);
});

test('business sidebar places overview, accounts & transactions first, then payments, suite, integrations, and org settings', () => {
  const labels = WORKSPACE_SIDEBAR_CONFIG.business.items.map((item) => item.label);
  assert.deepEqual(labels, [
    'Overview',
    'Accounts',
    'Transactions',
    'Collections',
    'Payment Links',
    'Subscriptions',
    'Payouts',
    'Refunds',
    'Banks & MoMo',
    'Platform Suite',
    'Checkout Integration',
    'API Keys',
    'Reports',
    'Team',
    'Verification (KYB)',
    'Settings',
  ]);
  const suiteChildren = WORKSPACE_SIDEBAR_CONFIG.business.items
    .find((item) => item.label === 'Platform Suite')
    ?.children?.map((c) => c.label);
  assert.deepEqual(suiteChildren, [
    'Virtual Accounts',
    'Cards',
    'Invoicing',
    'FX',
    'Beneficiaries',
    'Split Payments',
    'Marketplace',
    'My Settlements',
    'Looma Tax',
    'Disputes',
  ]);
});

test('developers and admin sidebars keep every route unique and ordered logically', () => {
  assert.deepEqual(
    WORKSPACE_SIDEBAR_CONFIG.developers.items.map((i) => i.label),
    ['Overview', 'Applications', 'API Keys', 'Webhooks', 'Looma Tax', 'Event Logs', 'Usage', 'API Reference']
  );

  assert.deepEqual(
    WORKSPACE_SIDEBAR_CONFIG.admin.items.map((i) => i.label),
    [
      'Overview',
      'Users',
      'Merchants',
      'Accounts',
      'Transactions',
      'Verification Queue',
      'Risk Review',
      'Compliance',
      'Audit Trail',
      'Ledger',
      'Settlements',
      'Reconciliation',
      'Providers',
      'Markets',
      'Platform Suite',
    ]
  );

  const allPaths = getAllWorkspaceSidebarPaths();
  assert.equal(allPaths.length, 15 + 25 + 8 + 22);
  assert.equal(new Set(allPaths).size, allPaths.length);
});

test('groupSidebarItemsBySection groups contiguous sidebar links cleanly', () => {
  const personalGroups = groupSidebarItemsBySection(WORKSPACE_SIDEBAR_CONFIG.personal.items);
  assert.deepEqual(
    personalGroups.map((g) => g.title),
    ['Core', 'Money Movement', 'Infrastructure', 'Account']
  );

  const businessGroups = groupSidebarItemsBySection(WORKSPACE_SIDEBAR_CONFIG.business.items);
  assert.deepEqual(
    businessGroups.map((g) => g.title),
    ['Core', 'Payments', 'Infrastructure', 'Developers & Reports', 'Organization']
  );
});

test('every admin sidebar route maps to its own dedicated view without shared page branches', () => {
  const workspaceSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/AdminWorkspace.tsx'),
    'utf8'
  );
  const directAdminPaths = WORKSPACE_SIDEBAR_CONFIG.admin.items
    .filter((item) => !item.children)
    .map((item) => item.path);

  assert.equal(new Set(directAdminPaths).size, directAdminPaths.length);

  for (const routePath of directAdminPaths) {
    const dedicatedBranchPattern = new RegExp(`\\{subRoute === '${routePath}' && \\(`);
    assert.match(
      workspaceSource,
      dedicatedBranchPattern,
      `Expected ${routePath} to have its own dedicated JSX section in AdminWorkspace.tsx`
    );
  }
});

