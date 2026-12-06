import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCardPreviewModel,
  formatCardExpiry,
  sanitizeLast4,
  type PreviewCardholderInfo,
  type PreviewIssuedCardInput,
  type PreviewWalletInfo,
} from './cardPreview';

const SAMPLE_CARDHOLDERS: PreviewCardholderInfo[] = [
  { id: 'ch_1', fullName: 'Kwame Mensah', email: 'kwame@example.com' },
  { id: 'ch_2', fullName: 'Ama Boateng', email: 'ama@example.com' },
];

const SAMPLE_WALLETS: PreviewWalletInfo[] = [
  { id: 'wal_ghs', currency: 'GHS', balance: { formattedAvailable: 'GHS 2,500.00' } },
  { id: 'wal_usd', currency: 'USD', balance: { formattedAvailable: 'USD 1,200.00' } },
  { id: 'wal_ngn', currency: 'NGN', balance: { formattedAvailable: 'NGN 450,000.00' } },
];

test('buildCardPreviewModel formats live draft preview from form fields', () => {
  const model = buildCardPreviewModel({
    issuedCard: null,
    draft: {
      cardholderId: 'ch_1',
      fundingWalletId: 'wal_usd',
      cardType: 'PHYSICAL',
      brand: 'MASTERCARD',
      limitMajor: '1250.50',
      spendingInterval: 'WEEKLY',
    },
    cardholders: SAMPLE_CARDHOLDERS,
    wallets: SAMPLE_WALLETS,
  });

  assert.equal(model.mode, 'DRAFT');
  assert.equal(model.cardId, null);
  assert.equal(model.cardholderName, 'Kwame Mensah');
  assert.equal(model.brand, 'MASTERCARD');
  assert.equal(model.cardType, 'PHYSICAL');
  assert.equal(model.currency, 'USD');
  assert.equal(model.maskedPan, '•••• •••• •••• ••••');
  assert.equal(model.expiry, 'MM/YY');
  assert.equal(model.status, 'DRAFT');
  assert.equal(model.spendingLimitDisplay, 'USD 1,250.50');
  assert.equal(model.spendingInterval, 'WEEKLY');
  assert.equal(model.walletLabel, 'USD Wallet (USD 1,200.00)');
  assert.equal(model.walletAvailableDisplay, 'USD 1,200.00');
});

test('buildCardPreviewModel handles empty or invalid draft limit cleanly', () => {
  const emptyLimit = buildCardPreviewModel({
    issuedCard: null,
    draft: {
      cardholderId: '',
      fundingWalletId: 'wal_ngn',
      cardType: 'VIRTUAL',
      brand: 'VISA',
      limitMajor: '',
      spendingInterval: 'MONTHLY',
      fallbackCardholderName: 'Akosua Darko',
    },
    cardholders: SAMPLE_CARDHOLDERS,
    wallets: SAMPLE_WALLETS,
  });

  assert.equal(emptyLimit.cardholderName, 'Akosua Darko');
  assert.equal(emptyLimit.currency, 'NGN');
  assert.equal(emptyLimit.spendingLimitDisplay, 'No limit set');

  const zeroLimit = buildCardPreviewModel({
    issuedCard: null,
    draft: {
      cardholderId: '',
      fundingWalletId: 'wal_ghs',
      cardType: 'VIRTUAL',
      brand: 'VISA',
      limitMajor: '0',
      spendingInterval: 'DAILY',
    },
    cardholders: SAMPLE_CARDHOLDERS,
    wallets: SAMPLE_WALLETS,
  });

  assert.equal(zeroLimit.cardholderName, 'Cardholder Name');
  assert.equal(zeroLimit.spendingLimitDisplay, 'No limit set');
});

test('buildCardPreviewModel renders issued card with PCI-masked PAN and status', () => {
  const issued: PreviewIssuedCardInput = {
    id: 'card_99',
    cardholderId: 'ch_2',
    fundingAccountId: 'wal_ghs',
    cardType: 'VIRTUAL',
    brand: 'VISA',
    currency: 'GHS',
    last4: '4242',
    expMonth: 4,
    expYear: 2029,
    status: 'FROZEN',
    formattedSpendingLimit: 'GHS 500.00',
    spendingInterval: 'DAILY',
  };

  const model = buildCardPreviewModel({
    issuedCard: issued,
    draft: {
      cardholderId: 'ch_1',
      fundingWalletId: 'wal_usd',
      cardType: 'PHYSICAL',
      brand: 'MASTERCARD',
      limitMajor: '999',
      spendingInterval: 'MONTHLY',
    },
    cardholders: SAMPLE_CARDHOLDERS,
    wallets: SAMPLE_WALLETS,
  });

  assert.equal(model.mode, 'ISSUED');
  assert.equal(model.cardId, 'card_99');
  assert.equal(model.cardholderName, 'Ama Boateng');
  assert.equal(model.brand, 'VISA');
  assert.equal(model.cardType, 'VIRTUAL');
  assert.equal(model.currency, 'GHS');
  assert.equal(model.maskedPan, '•••• •••• •••• 4242');
  assert.equal(model.last4, '4242');
  assert.equal(model.expiry, '04/29');
  assert.equal(model.status, 'FROZEN');
  assert.equal(model.spendingLimitDisplay, 'GHS 500.00');
  assert.equal(model.spendingInterval, 'DAILY');
  assert.equal(model.walletLabel, 'GHS Wallet (GHS 2,500.00)');
});

test('sanitizeLast4 strips non-digits and keeps only the final 4 digits', () => {
  assert.equal(sanitizeLast4('4111111111114821'), '4821');
  assert.equal(sanitizeLast4('1234'), '1234');
  assert.equal(formatCardExpiry(12, 2030), '12/30');
});
