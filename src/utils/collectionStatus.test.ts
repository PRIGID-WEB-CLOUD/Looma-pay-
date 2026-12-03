import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countOpenAwaitingCheckouts,
  getCollectionDisplayStatus,
  isCollectedReusableCheckout,
  matchesCollectionFilter,
} from './collectionStatus';

test('account default checkout with collected payments shows Collected status instead of Awaiting Payment', () => {
  const collectedDefault = {
    status: 'REQUIRES_ACTION',
    isAccountDefault: true,
    paymentsCount: 3,
  };
  assert.equal(isCollectedReusableCheckout(collectedDefault), true);
  assert.deepEqual(getCollectionDisplayStatus(collectedDefault), {
    label: 'Collected (3 payments) · Reusable',
    tone: 'completed',
  });
  assert.equal(matchesCollectionFilter(collectedDefault, 'SUCCEEDED'), true);
  assert.equal(matchesCollectionFilter(collectedDefault, 'REQUIRES_ACTION'), false);
  assert.equal(matchesCollectionFilter(collectedDefault, 'ALL'), true);
});

test('account default checkout with 1 collected payment uses singular label', () => {
  const singleCollected = {
    status: 'REQUIRES_ACTION',
    isAccountDefault: true,
    paymentsCount: 1,
  };
  assert.equal(getCollectionDisplayStatus(singleCollected).label, 'Collected (1 payment) · Reusable');
});

test('uncollected account default checkout remains awaiting and active reusable', () => {
  const freshDefault = {
    status: 'REQUIRES_ACTION',
    isAccountDefault: true,
    paymentsCount: 0,
  };
  assert.equal(isCollectedReusableCheckout(freshDefault), false);
  assert.deepEqual(getCollectionDisplayStatus(freshDefault), {
    label: 'Active · Reusable',
    tone: 'awaiting',
  });
  assert.equal(matchesCollectionFilter(freshDefault, 'REQUIRES_ACTION'), true);
  assert.equal(matchesCollectionFilter(freshDefault, 'SUCCEEDED'), false);
});

test('open checkout counter excludes already-collected reusable default checkouts', () => {
  const intents = [
    { status: 'REQUIRES_ACTION', isAccountDefault: true, paymentsCount: 3 },
    { status: 'REQUIRES_ACTION', isAccountDefault: false, paymentsCount: 0 },
    { status: 'SUCCEEDED', isAccountDefault: false, paymentsCount: 1 },
    { status: 'EXPIRED', isAccountDefault: false, paymentsCount: 0 },
  ];
  assert.equal(countOpenAwaitingCheckouts(intents), 1);
});
