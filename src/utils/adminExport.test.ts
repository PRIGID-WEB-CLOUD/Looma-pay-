import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeCsvCell,
  buildCsvDocument,
  parseNonNegativeMajorToMinor,
  formatMinorToMajorInput,
  buildTransactionsCsv,
  buildAuditLogsCsv,
} from './adminExport';

test('escapeCsvCell handles commas, quotes, newlines, and nulls safely', () => {
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeCsvCell('a, b'), '"a, b"');
  assert.equal(escapeCsvCell('say "hi"'), '"say ""hi"""');
  assert.equal(escapeCsvCell(null), '');
  assert.equal(escapeCsvCell(undefined), '');
});

test('buildCsvDocument generates RFC-4180 CRLF lines', () => {
  const csv = buildCsvDocument(['Col A', 'Col B'], [['1', 'Hello, World']]);
  assert.equal(csv, 'Col A,Col B\r\n1,"Hello, World"\r\n');
});

test('parseNonNegativeMajorToMinor parses 0, whole, and 2-decimal amounts cleanly', () => {
  assert.equal(parseNonNegativeMajorToMinor('0'), '0');
  assert.equal(parseNonNegativeMajorToMinor('50000'), '5000000');
  assert.equal(parseNonNegativeMajorToMinor('125.5'), '12550');
  assert.equal(parseNonNegativeMajorToMinor('125.55'), '12555');
  assert.equal(parseNonNegativeMajorToMinor('-10'), null);
  assert.equal(parseNonNegativeMajorToMinor('12.345'), null);
  assert.equal(parseNonNegativeMajorToMinor('abc'), null);
});

test('formatMinorToMajorInput converts minor integer strings back to 2 decimals', () => {
  assert.equal(formatMinorToMajorInput('5000000'), '50000.00');
  assert.equal(formatMinorToMajorInput('0'), '0.00');
  assert.equal(formatMinorToMajorInput('bad'), '0.00');
});

test('buildTransactionsCsv and buildAuditLogsCsv include expected rows', () => {
  const txCsv = buildTransactionsCsv([
    {
      id: 'tx_1',
      reference: 'LP-1',
      idempotencyKey: 'idem_1',
      transactionType: 'PAYMENT',
      status: 'SUCCEEDED',
      currency: 'GHS',
      amountMinor: '1000',
      feeMinor: '15',
      netAmountMinor: '985',
      formattedAmount: 'GHS 10.00',
      formattedFee: 'GHS 0.15',
      formattedNet: 'GHS 9.85',
      authorizationStatus: 'CAPTURED',
      ledgerPostingStatus: 'POSTED',
      settlementStatus: 'SETTLED',
      reconciliationStatus: 'MATCHED',
      isSimulated: true,
      description: 'Test, Item',
      channel: 'MTN_MOMO_GH',
      metadata: {},
      createdBy: 'usr_1',
      createdAt: '2026-12-06T00:00:00.000Z',
    },
  ]);
  assert.match(txCsv, /Transaction ID,Reference/);
  assert.match(txCsv, /tx_1,LP-1,PAYMENT,SUCCEEDED,GHS,GHS 10\.00/);
  assert.match(txCsv, /"Test, Item"/);

  const auditCsv = buildAuditLogsCsv([
    {
      id: 'aud_1',
      actorId: 'usr_admin',
      actorName: 'Admin User',
      actorRole: 'SUPER_AUDITOR',
      action: 'ADMIN_USER_ROLE_UPDATED',
      resourceType: 'USER',
      resourceId: 'usr_2',
      ipAddress: '127.0.0.1',
      mfaVerified: true,
      details: { previousRole: 'NONE', newRole: 'STAFF' },
      immutableHash: 'sha256_abc',
      createdAt: '2026-12-06T00:00:00.000Z',
    },
  ]);
  assert.match(auditCsv, /Immutable Hash/);
  assert.match(auditCsv, /ADMIN_USER_ROLE_UPDATED/);
  assert.match(auditCsv, /sha256_abc/);
});
