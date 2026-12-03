import React from 'react';
import { Lock } from 'lucide-react';
import {
  CHECKOUT_SKELETON_DURATION_MS,
  getSkeletonProgressRatio,
  getSkeletonRemainingSeconds,
} from '../utils/checkoutSkeleton';

interface CheckoutSkeletonProps {
  elapsedMs: number;
  totalDurationMs?: number;
}

export const CheckoutSkeleton: React.FC<CheckoutSkeletonProps> = ({
  elapsedMs,
  totalDurationMs = CHECKOUT_SKELETON_DURATION_MS,
}) => {
  const remainingSeconds = getSkeletonRemainingSeconds(elapsedMs, totalDurationMs);
  const progressRatio = getSkeletonProgressRatio(elapsedMs, totalDurationMs);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="checkout-skeleton"
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
    >
      {/* Top compositor-only progress rail */}
      <div className="h-1 w-full bg-slate-100 overflow-hidden" aria-hidden="true">
        <div
          className="h-full w-full bg-blue-600 origin-left transition-transform duration-200 ease-out"
          style={{ transform: `scaleX(${progressRatio})` }}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* LEFT PANEL SKELETON: Merchant Identity & Order Summary */}
        <section
          aria-hidden="true"
          className="lg:col-span-5 bg-slate-50/70 border-b lg:border-b-0 lg:border-r border-slate-200 p-6 sm:p-8 flex flex-col justify-between gap-8"
        >
          <div className="space-y-6">
            {/* Merchant Identity */}
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-slate-200/80 motion-safe:animate-pulse shrink-0" />
              <div className="space-y-2 flex-1 min-w-0">
                <div className="h-4 w-32 rounded-md bg-slate-200/80 motion-safe:animate-pulse" />
                <div className="h-3 w-24 rounded-md bg-slate-200/60 motion-safe:animate-pulse" />
              </div>
            </div>

            {/* Hero Amount */}
            <div className="space-y-2.5">
              <div className="h-3 w-20 rounded bg-slate-200/70 motion-safe:animate-pulse" />
              <div className="h-9 w-44 rounded-lg bg-slate-200/90 motion-safe:animate-pulse" />
              <div className="pt-2 space-y-2">
                <div className="h-4 w-52 rounded bg-slate-200/80 motion-safe:animate-pulse" />
                <div className="h-3 w-36 rounded bg-slate-200/60 motion-safe:animate-pulse" />
                <div className="h-3 w-28 rounded bg-slate-200/60 motion-safe:animate-pulse" />
              </div>
            </div>

            {/* Summary Breakdown Rows */}
            <div className="pt-5 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="h-3.5 w-20 rounded bg-slate-200/70 motion-safe:animate-pulse" />
                <div className="h-3.5 w-16 rounded bg-slate-200/80 motion-safe:animate-pulse" />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div className="h-3.5 w-32 rounded bg-slate-200/70 motion-safe:animate-pulse" />
                <div className="h-3.5 w-12 rounded bg-slate-200/70 motion-safe:animate-pulse" />
              </div>
              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-4">
                <div className="h-4 w-20 rounded bg-slate-200/90 motion-safe:animate-pulse" />
                <div className="h-4 w-24 rounded bg-slate-200/90 motion-safe:animate-pulse" />
              </div>
            </div>
          </div>

          {/* Security Footer Placeholder */}
          <div className="pt-5 border-t border-slate-200 flex items-start gap-2.5">
            <div className="w-4 h-4 rounded bg-slate-200/80 motion-safe:animate-pulse shrink-0 mt-0.5" />
            <div className="space-y-1.5 flex-1">
              <div className="h-3 w-full rounded bg-slate-200/70 motion-safe:animate-pulse" />
              <div className="h-3 w-3/4 rounded bg-slate-200/60 motion-safe:animate-pulse" />
            </div>
          </div>
        </section>

        {/* RIGHT PANEL SKELETON: Customer Info & Payment Method Form */}
        <section className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-5" aria-hidden="true">
            {/* Customer Information Section */}
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="h-5 w-40 rounded-md bg-slate-200/90 motion-safe:animate-pulse" />
                <div className="h-3 w-64 max-w-full rounded bg-slate-200/60 motion-safe:animate-pulse" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <div className="h-3 w-24 rounded bg-slate-200/70 motion-safe:animate-pulse" />
                  <div className="h-[44px] w-full rounded-lg bg-slate-100 border border-slate-200/80 motion-safe:animate-pulse" />
                </div>
                <div className="space-y-1.5">
                  <div className="h-3 w-24 rounded bg-slate-200/70 motion-safe:animate-pulse" />
                  <div className="h-[44px] w-full rounded-lg bg-slate-100 border border-slate-200/80 motion-safe:animate-pulse" />
                </div>
              </div>
            </div>

            {/* Payment Method Section */}
            <div className="space-y-4 pt-4 border-t border-slate-100">
              <div className="space-y-1.5">
                <div className="h-5 w-32 rounded-md bg-slate-200/90 motion-safe:animate-pulse" />
                <div className="h-3 w-52 max-w-full rounded bg-slate-200/60 motion-safe:animate-pulse" />
              </div>

              {/* Method Switcher Skeleton */}
              <div className="grid grid-cols-3 gap-2">
                <div className="h-[46px] rounded-xl bg-slate-100 border border-slate-200/90 motion-safe:animate-pulse" />
                <div className="h-[46px] rounded-xl bg-slate-100 border border-slate-200/90 motion-safe:animate-pulse" />
                <div className="h-[46px] rounded-xl bg-slate-100 border border-slate-200/90 motion-safe:animate-pulse" />
              </div>

              {/* Payment Inputs Skeleton */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="h-3 w-20 rounded bg-slate-200/70 motion-safe:animate-pulse" />
                  <div className="h-[44px] w-full rounded-lg bg-slate-100 border border-slate-200/80 motion-safe:animate-pulse" />
                </div>
                <div className="space-y-1.5">
                  <div className="h-3 w-28 rounded bg-slate-200/70 motion-safe:animate-pulse" />
                  <div className="h-[44px] w-full rounded-lg bg-slate-100 border border-slate-200/80 motion-safe:animate-pulse" />
                </div>
              </div>

              {/* Primary Pay Button Skeleton */}
              <div className="h-[48px] w-full rounded-xl bg-slate-200/90 motion-safe:animate-pulse" />
            </div>
          </div>

          {/* Quiet accessible loading metadata (no pills, no pulsing dots) */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span>Preparing secure checkout session</span>
            </span>
            <span className="font-mono tabular-nums text-slate-600">
              {remainingSeconds > 0 ? `Ready in ${remainingSeconds}s` : 'Finalizing...'}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
};

export default CheckoutSkeleton;
