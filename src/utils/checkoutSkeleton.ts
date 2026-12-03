export const CHECKOUT_SKELETON_DURATION_MS = 20_000;

export function getSkeletonRemainingSeconds(
  elapsedMs: number,
  totalDurationMs: number = CHECKOUT_SKELETON_DURATION_MS
): number {
  const safeDuration = Math.max(0, totalDurationMs);
  const safeElapsed = Math.max(0, elapsedMs);
  const remainingMs = Math.max(0, safeDuration - safeElapsed);
  return Math.ceil(remainingMs / 1000);
}

export function getSkeletonProgressRatio(
  elapsedMs: number,
  totalDurationMs: number = CHECKOUT_SKELETON_DURATION_MS
): number {
  if (totalDurationMs <= 0) return 1;
  const clamped = Math.min(Math.max(0, elapsedMs), totalDurationMs);
  return clamped / totalDurationMs;
}

export function resolveCheckoutSkeletonDurationMs(search?: string | null): number {
  if (!search) return CHECKOUT_SKELETON_DURATION_MS;
  try {
    const params = new URLSearchParams(search);
    if (params.get('noskeleton') === '1') {
      return 0;
    }
    return CHECKOUT_SKELETON_DURATION_MS;
  } catch {
    return CHECKOUT_SKELETON_DURATION_MS;
  }
}
