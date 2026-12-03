import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHECKOUT_SKELETON_DURATION_MS,
  getSkeletonProgressRatio,
  getSkeletonRemainingSeconds,
  resolveCheckoutSkeletonDurationMs,
} from './checkoutSkeleton';

test('checkout skeleton defaults to 20 seconds (20,000 ms)', () => {
  assert.equal(CHECKOUT_SKELETON_DURATION_MS, 20_000);
  assert.equal(resolveCheckoutSkeletonDurationMs(''), 20_000);
  assert.equal(resolveCheckoutSkeletonDurationMs('?embed=1'), 20_000);
});

test('checkout skeleton remaining seconds counts down cleanly from 20 to 0', () => {
  assert.equal(getSkeletonRemainingSeconds(0), 20);
  assert.equal(getSkeletonRemainingSeconds(1_000), 19);
  assert.equal(getSkeletonRemainingSeconds(10_500), 10);
  assert.equal(getSkeletonRemainingSeconds(19_999), 1);
  assert.equal(getSkeletonRemainingSeconds(20_000), 0);
  assert.equal(getSkeletonRemainingSeconds(25_000), 0);
  assert.equal(getSkeletonRemainingSeconds(-500), 20);
});

test('checkout skeleton progress ratio clamps cleanly between 0 and 1', () => {
  assert.equal(getSkeletonProgressRatio(-100), 0);
  assert.equal(getSkeletonProgressRatio(0), 0);
  assert.equal(getSkeletonProgressRatio(10_000), 0.5);
  assert.equal(getSkeletonProgressRatio(20_000), 1);
  assert.equal(getSkeletonProgressRatio(35_000), 1);
});

test('checkout skeleton honors explicit noskeleton=1 opt-out when present', () => {
  assert.equal(resolveCheckoutSkeletonDurationMs('?noskeleton=1'), 0);
  assert.equal(resolveCheckoutSkeletonDurationMs('?embed=1&noskeleton=1'), 0);
});
