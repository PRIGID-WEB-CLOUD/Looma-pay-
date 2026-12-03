import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCardCvcInput,
  formatCardExpiryInput,
  formatCardNumberInput,
  validateCheckoutCardInput,
} from './cardValidation';

test('formatCardNumberInput, formatCardExpiryInput, and formatCardCvcInput format inputs cleanly', () => {
  assert.equal(formatCardNumberInput('4242424242424242'), '4242 4242 4242 4242');
  assert.equal(formatCardExpiryInput('1229'), '12/29');
  assert.equal(formatCardExpiryInput('4'), '04/');
  assert.equal(formatCardCvcInput('123a'), '123');
  assert.equal(formatCardCvcInput('12345'), '1234');
});

test('validateCheckoutCardInput enforces card number, expiration date (MM/YY), and CVC (3-4 digits)', () => {
  const refDate = new Date('2026-06-15T00:00:00Z');

  const valid = validateCheckoutCardInput({
    cardNumber: '4242 4242 4242 4242',
    cardExpiry: '08/28',
    cardCvc: '482',
    referenceDate: refDate,
  });
  assert.equal(valid.valid, true);
  if (valid.valid) {
    assert.equal(valid.sanitizedNumber, '4242424242424242');
    assert.equal(valid.last4, '4242');
    assert.equal(valid.formattedExpiry, '08/28');
    assert.equal(valid.sanitizedCvc, '482');
  }

  const missingExpiry = validateCheckoutCardInput({
    cardNumber: '4242 4242 4242 4242',
    cardExpiry: '',
    cardCvc: '123',
    referenceDate: refDate,
  });
  assert.equal(missingExpiry.valid, false);
  if (!missingExpiry.valid) {
    assert.match(missingExpiry.error, /expiration date/i);
  }

  const expiredCard = validateCheckoutCardInput({
    cardNumber: '4242 4242 4242 4242',
    cardExpiry: '05/26',
    cardCvc: '123',
    referenceDate: refDate,
  });
  assert.equal(expiredCard.valid, false);
  if (!expiredCard.valid) {
    assert.match(expiredCard.error, /expired/i);
  }

  const missingCvc = validateCheckoutCardInput({
    cardNumber: '4242 4242 4242 4242',
    cardExpiry: '12/28',
    cardCvc: '',
    referenceDate: refDate,
  });
  assert.equal(missingCvc.valid, false);
  if (!missingCvc.valid) {
    assert.match(missingCvc.error, /CVC/i);
  }

  const shortCvc = validateCheckoutCardInput({
    cardNumber: '4242 4242 4242 4242',
    cardExpiry: '12/28',
    cardCvc: '12',
    referenceDate: refDate,
  });
  assert.equal(shortCvc.valid, false);
  if (!shortCvc.valid) {
    assert.match(shortCvc.error, /3 or 4 digits/i);
  }
});
