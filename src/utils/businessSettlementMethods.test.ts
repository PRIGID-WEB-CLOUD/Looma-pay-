import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUSINESS_SETTLEMENT_METHOD_TYPES,
  filterBusinessSettlementMethods,
  isBusinessSettlementMethodType,
  validateBusinessSettlementMethodType,
} from './businessSettlementMethods.ts';

test('business settlement method types include only BANK_ACCOUNT and MOBILE_MONEY', () => {
  assert.deepEqual([...BUSINESS_SETTLEMENT_METHOD_TYPES], ['BANK_ACCOUNT', 'MOBILE_MONEY']);
  assert.equal(isBusinessSettlementMethodType('BANK_ACCOUNT'), true);
  assert.equal(isBusinessSettlementMethodType('MOBILE_MONEY'), true);
  assert.equal(isBusinessSettlementMethodType('TOKENIZED_CARD'), false);
});

test('filterBusinessSettlementMethods excludes tokenized cards and keeps banks and mobile money', () => {
  const methods = [
    { id: 'pm_1', methodType: 'BANK_ACCOUNT', label: 'Operating Bank' },
    { id: 'pm_2', methodType: 'TOKENIZED_CARD', label: 'Visa 4242' },
    { id: 'pm_3', methodType: 'MOBILE_MONEY', label: 'MTN MoMo' },
  ];
  const filtered = filterBusinessSettlementMethods(methods);
  assert.deepEqual(
    filtered.map((m) => m.id),
    ['pm_1', 'pm_3']
  );
});

test('validateBusinessSettlementMethodType rejects cards for BUSINESS accounts but allows PERSONAL cards', () => {
  assert.equal(validateBusinessSettlementMethodType('BUSINESS', 'BANK_ACCOUNT'), null);
  assert.equal(validateBusinessSettlementMethodType('BUSINESS', 'MOBILE_MONEY'), null);
  assert.match(
    validateBusinessSettlementMethodType('BUSINESS', 'TOKENIZED_CARD') || '',
    /only support bank accounts and mobile money/i
  );
  assert.equal(validateBusinessSettlementMethodType('PERSONAL', 'TOKENIZED_CARD'), null);
});
