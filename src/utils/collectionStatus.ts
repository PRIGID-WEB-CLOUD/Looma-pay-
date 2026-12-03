export type CollectionFilterTab = 'ALL' | 'REQUIRES_ACTION' | 'SUCCEEDED' | 'FAILED';

export interface CollectionIntentLike {
  status: string;
  isAccountDefault?: boolean;
  paymentsCount?: number;
}

export function isCollectedReusableCheckout(pi: CollectionIntentLike): boolean {
  return Boolean(pi.isAccountDefault && (pi.paymentsCount || 0) > 0);
}

export function getCollectionDisplayStatus(pi: CollectionIntentLike): {
  label: string;
  tone: 'completed' | 'awaiting' | 'failed' | 'muted';
} {
  if (pi.isAccountDefault) {
    const count = pi.paymentsCount || 0;
    if (count > 0) {
      return {
        label: `Collected (${count} ${count === 1 ? 'payment' : 'payments'}) · Reusable`,
        tone: 'completed',
      };
    }
    return {
      label: 'Active · Reusable',
      tone: 'awaiting',
    };
  }

  switch (pi.status) {
    case 'SUCCEEDED':
      return { label: 'Completed', tone: 'completed' };
    case 'REQUIRES_ACTION':
      return { label: 'Awaiting Payment', tone: 'awaiting' };
    case 'FAILED':
      return { label: 'Declined', tone: 'failed' };
    case 'EXPIRED':
      return { label: 'Expired', tone: 'muted' };
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'muted' };
    default:
      return { label: pi.status, tone: 'muted' };
  }
}

export function matchesCollectionFilter(
  pi: CollectionIntentLike,
  filter: CollectionFilterTab
): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'SUCCEEDED') {
    return pi.status === 'SUCCEEDED' || isCollectedReusableCheckout(pi);
  }
  if (filter === 'REQUIRES_ACTION') {
    return pi.status === 'REQUIRES_ACTION' && !isCollectedReusableCheckout(pi);
  }
  return pi.status === filter;
}

export function countOpenAwaitingCheckouts(intents: CollectionIntentLike[]): number {
  return intents.filter((pi) => matchesCollectionFilter(pi, 'REQUIRES_ACTION')).length;
}
