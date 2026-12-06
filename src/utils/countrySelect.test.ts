import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countryCodeToFlag,
  formatCountryRailSubtitle,
  resolveCountryPickerPresentation,
  sortAndFilterCountryOptions,
  type CountrySelectOption,
} from './countrySelect';

test('countryCodeToFlag converts 2-letter ISO codes and falls back to globe for INTL', () => {
  assert.equal(countryCodeToFlag('AO'), '🇦🇴');
  assert.equal(countryCodeToFlag('gh'), '🇬🇭');
  assert.equal(countryCodeToFlag('CD'), '🇨🇩');
  assert.equal(countryCodeToFlag('GLOBAL_US'), '🇺🇸');
  assert.equal(countryCodeToFlag('INTL'), '🌐');
});

test('formatCountryRailSubtitle formats currency and singular/plural counts cleanly', () => {
  assert.equal(
    formatCountryRailSubtitle({ currency: 'AOA', count: 3, unit: 'bank' }),
    'AOA · 3 banks'
  );
  assert.equal(
    formatCountryRailSubtitle({ currency: 'BI', count: 1, unit: 'bank' }),
    'BI · 1 bank'
  );
  assert.equal(
    formatCountryRailSubtitle({ currency: 'GHS', callingCode: '+233', count: 3, unit: 'wallet' }),
    'GHS · +233 · 3 wallets'
  );
});

test('sortAndFilterCountryOptions sorts alphabetically (Benin before Burkina Faso and Burundi) and filters by query', () => {
  const sample: CountrySelectOption[] = [
    { value: 'AO', name: 'Angola', subtitle: 'AOA · 3 banks', group: 'primary' },
    { value: 'BF', name: 'Burkina Faso', subtitle: 'XOF · 4 banks', group: 'primary' },
    { value: 'BI', name: 'Burundi', subtitle: 'BIF · 3 banks', group: 'primary' },
    { value: 'BJ', name: 'Benin', subtitle: 'XOF · 4 banks', group: 'primary' },
    { value: 'CD', name: 'Democratic Republic of the Congo', subtitle: 'CDF · 4 banks', group: 'primary' },
    { value: 'INTL', name: 'International Bank', subtitle: 'SWIFT / IBAN', group: 'global' },
  ];

  const sorted = sortAndFilterCountryOptions(sample, '');
  assert.deepEqual(
    sorted.primary.map((o) => o.name),
    ['Angola', 'Benin', 'Burkina Faso', 'Burundi', 'Democratic Republic of the Congo']
  );
  assert.deepEqual(
    sorted.global.map((o) => o.name),
    ['International Bank']
  );

  const byName = sortAndFilterCountryOptions(sample, 'congo');
  assert.equal(byName.primary.length, 1);
  assert.equal(byName.primary[0].value, 'CD');

  const byCurrency = sortAndFilterCountryOptions(sample, 'aoa');
  assert.equal(byCurrency.primary.length, 1);
  assert.equal(byCurrency.primary[0].value, 'AO');
});

test('resolveCountryPickerPresentation returns bottom-sheet for mobile and 2-column centered modal for desktop', () => {
  const mobile = resolveCountryPickerPresentation('mobile', 390);
  assert.deepEqual(mobile, {
    device: 'mobile',
    variant: 'bottom-sheet',
    showDragHandle: true,
    columns: 1,
    autoFocusSearch: false,
    showKeyboardHints: false,
  });

  const desktop = resolveCountryPickerPresentation('desktop', 1440);
  assert.deepEqual(desktop, {
    device: 'desktop',
    variant: 'modal',
    showDragHandle: false,
    columns: 2,
    autoFocusSearch: true,
    showKeyboardHints: true,
  });

  const compactDesktop = resolveCountryPickerPresentation('desktop', 640);
  assert.equal(compactDesktop.variant, 'modal');
  assert.equal(compactDesktop.columns, 1);
});
