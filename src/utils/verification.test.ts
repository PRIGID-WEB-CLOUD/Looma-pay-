import test from 'node:test';
import assert from 'node:assert/strict';
import {
  maskDocumentIdentifier,
  validateKybSubmission,
  validateKycSubmission,
} from './verification';

test('maskDocumentIdentifier masks short and standard IDs without exposing full values', () => {
  assert.equal(maskDocumentIdentifier('GHA-728192011-4'), 'GHA-****-4');
  assert.equal(maskDocumentIdentifier('12345'), '12****5');
  assert.equal(maskDocumentIdentifier('AB12'), 'A***');
});

test('validateKycSubmission rejects empty or too-short document numbers and accepts valid input', () => {
  assert.ok(
    validateKycSubmission({
      requestedTier: 'TIER_2',
      idDocumentType: 'National ID / Passport',
      idDocumentNumber: '12',
    })
  );
  assert.equal(
    validateKycSubmission({
      requestedTier: 'TIER_2',
      idDocumentType: 'Ghana Card (NIA)',
      idDocumentNumber: 'GHA-728192011-4',
      tinNumber: 'P0012345678',
    }),
    null
  );
});

test('validateKybSubmission enforces required company and UBO fields and bounds ownership percentage', () => {
  const valid = {
    legalName: 'Kente Commerce Ltd',
    registrationNumber: 'CS-192837465',
    taxId: 'C0098765432',
    entityType: 'PRIVATE_LIMITED',
    countryCode: 'GH',
    registeredAddress: '14 Independence Ave, Accra',
    beneficialOwnerName: 'Kwame Mensah',
    beneficialOwnerOwnershipPct: 60,
    beneficialOwnerIdNumber: 'GHA-882910221-1',
    incorporationDocumentRef: 'CERT-INC-2026-01',
  };
  assert.equal(validateKybSubmission(valid), null);
  assert.ok(validateKybSubmission({ ...valid, registrationNumber: '' }));
  assert.ok(validateKybSubmission({ ...valid, taxId: '12' }));
  assert.ok(validateKybSubmission({ ...valid, beneficialOwnerOwnershipPct: 0 }));
  assert.ok(validateKybSubmission({ ...valid, beneficialOwnerOwnershipPct: 120 }));
  assert.ok(validateKybSubmission({ ...valid, beneficialOwnerIdNumber: '123' }));
});
