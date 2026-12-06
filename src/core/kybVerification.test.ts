import test from 'node:test';
import assert from 'node:assert/strict';
import { LoomaPayPlatformService } from './platform';

test('KYB submission, admin review, and state persistence lifecycle works end-to-end', () => {
  const platform = new LoomaPayPlatformService({ seedDemoData: true });

  const bizReg = platform.registerAccount({
    fullName: 'Abena Boateng',
    email: 'abena.kyb@kentecommerce.test',
    password: 'StrongPassword123!',
    accountType: 'BUSINESS',
    businessName: 'Kente Commerce',
    industry: 'Retail & Commerce',
    annualRevenue: '$100,000-$499,999',
    employeeCount: '11-50',
    countryCode: 'GH',
    phone: '+233241112233',
    defaultCurrency: 'GHS',
  });

  // Switch active user to newly registered business owner
  platform.switchActiveUser(bizReg.user.id);

  const submitted = platform.submitKybCase({
    legalName: 'Kente Commerce Limited',
    registrationNumber: 'CS-492019283',
    taxId: 'C0044556677',
    entityType: 'PRIVATE_LIMITED',
    countryCode: 'GH',
    registeredAddress: '14 Independence Avenue, Accra',
    beneficialOwnerName: 'Abena Boateng',
    beneficialOwnerOwnershipPct: 75,
    beneficialOwnerIdNumber: 'GHA-882910221-4',
    incorporationDocumentRef: 'RGD-INC-2026-881',
    websiteUrl: 'https://kentecommerce.test',
  });

  assert.equal(submitted.status, 'IN_REVIEW');
  assert.equal(submitted.beneficialOwnerIdMasked, 'GHA-****-4');
  assert.equal(submitted.legalName, 'Kente Commerce Limited');

  const userSnap = platform.getFullPlatformSnapshot({ scopeForUser: true });
  assert.equal(userSnap.businesses[0].kybStatus, 'PENDING');
  assert.equal(userSnap.kybCases.length, 1);
  assert.equal(userSnap.kybCases[0].id, submitted.id);

  // Persist & rehydrate state
  const exported = platform.exportState();
  const restored = new LoomaPayPlatformService({ seedDemoData: false });
  restored.hydrateState(exported);

  // Switch to compliance admin in restored instance and approve KYB case
  const adminSnap = restored.getFullPlatformSnapshot({ scopeForUser: false });
  const adminUser = adminSnap.users.find(
    (u) => u.adminRole === 'ADMIN_COMPLIANCE' || u.adminRole === 'ADMIN_FINANCE'
  );
  assert.ok(adminUser, 'Expected seeded admin user');
  restored.switchActiveUser(adminUser.id);

  const reviewed = restored.reviewKybCase({
    caseId: submitted.id,
    decision: 'APPROVED',
    notes: 'Registrar certificate and UBO ID verified.',
  });
  assert.equal(reviewed.status, 'APPROVED');
  assert.equal(reviewed.reviewerNotes, 'Registrar certificate and UBO ID verified.');

  restored.switchActiveUser(bizReg.user.id);
  const postApprovalSnap = restored.getFullPlatformSnapshot({ scopeForUser: true });
  assert.equal(postApprovalSnap.businesses[0].kybStatus, 'APPROVED');
  assert.equal(postApprovalSnap.kybCases[0].status, 'APPROVED');
});
