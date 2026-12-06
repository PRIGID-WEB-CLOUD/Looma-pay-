import React from 'react';
import { Lock, ShieldCheck, Wifi } from 'lucide-react';
import type { CardPreviewModel, IssuedCardStatus } from '../utils/cardPreview';

interface IssuedCardPreviewProps {
  model: CardPreviewModel;
  onShowDraft?: () => void;
  submittingAction?: string | null;
  onUpdateStatus?: (cardId: string, status: IssuedCardStatus) => void;
}

function formatIntervalLabel(interval: CardPreviewModel['spendingInterval']): string {
  switch (interval) {
    case 'DAILY':
      return 'Daily';
    case 'WEEKLY':
      return 'Weekly';
    case 'MONTHLY':
      return 'Monthly';
  }
}

function getStatusBadge(status: CardPreviewModel['status']): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'ACTIVE':
      return {
        label: 'Active',
        classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'FROZEN':
      return {
        label: 'Frozen',
        classes: 'bg-sky-50 text-sky-700 border-sky-200',
      };
    case 'CANCELLED':
      return {
        label: 'Cancelled',
        classes: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    case 'DRAFT':
    default:
      return {
        label: 'Draft Preview',
        classes: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}

export const IssuedCardPreview: React.FC<IssuedCardPreviewProps> = ({
  model,
  onShowDraft,
  submittingAction = null,
  onUpdateStatus,
}) => {
  const isPhysical = model.cardType === 'PHYSICAL';
  const isFrozen = model.status === 'FROZEN';
  const isCancelled = model.status === 'CANCELLED';
  const statusBadge = getStatusBadge(model.status);

  const cardSurfaceClass = isCancelled
    ? 'bg-gradient-to-br from-slate-700 via-slate-800 to-slate-900 border-slate-600/70 opacity-80'
    : isPhysical
      ? 'bg-gradient-to-br from-zinc-800 via-neutral-900 to-stone-950 border-zinc-600/70'
      : 'bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 border-slate-700/80';

  return (
    <div
      data-testid="card-preview-panel"
      className="bg-white rounded-xl border border-slate-200 p-6 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold text-slate-900">Card Preview</h2>
            <span
              data-testid="card-preview-status-badge"
              className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadge.classes}`}
            >
              {statusBadge.label}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {model.mode === 'DRAFT'
              ? 'Updates live as you configure your new card.'
              : `Viewing issued ${model.cardType.toLowerCase()} card ending in ${model.last4}.`}
          </p>
        </div>

        {model.mode === 'ISSUED' && onShowDraft && (
          <button
            type="button"
            onClick={onShowDraft}
            className="rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 px-3 py-1.5 text-xs font-semibold transition-colors"
          >
            Preview Draft
          </button>
        )}
      </div>

      <div className="flex flex-col md:flex-row items-start gap-6">
        {/* Physical / Virtual Banking Card Face (ISO/IEC 7810 ID-1 1.586:1 ratio) */}
        <div className="w-full max-w-[350px] md:w-[320px] xl:w-[350px] shrink-0">
          <div
            data-testid="card-preview-face"
            className={`relative aspect-[1.586/1] w-full rounded-2xl border p-5 sm:p-6 text-white shadow-md overflow-hidden flex flex-col justify-between select-none ${cardSurfaceClass}`}
          >
            {/* Subtle geometric architectural arcs — institutional fintech texture */}
            <svg
              aria-hidden="true"
              viewBox="0 0 360 227"
              className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.09]"
            >
              <circle cx="315" cy="25" r="140" fill="none" stroke="white" strokeWidth="1" />
              <circle cx="315" cy="25" r="195" fill="none" stroke="white" strokeWidth="1" />
              <circle cx="40" cy="220" r="110" fill="none" stroke="white" strokeWidth="1" />
            </svg>

            {isFrozen && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-sky-950/35 backdrop-blur-[1px]"
              />
            )}

            {/* Top bar: Issuer mark + type + currency + contactless */}
            <div className="relative z-10 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-white/15 border border-white/20 text-[11px] font-bold tracking-tight">
                  LP
                </span>
                <div>
                  <div className="text-xs font-semibold tracking-wider uppercase text-white">
                    Looma Pay
                  </div>
                  <div className="text-[10px] font-medium tracking-[0.14em] uppercase text-slate-300">
                    {model.cardType}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="rounded border border-white/20 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-white/95">
                  {model.currency}
                </span>
                <Wifi className="h-4 w-4 rotate-90 text-slate-300" aria-hidden="true" />
              </div>
            </div>

            {/* Middle: EMV Chip + Status Stamp when Frozen/Cancelled */}
            <div className="relative z-10 flex items-center justify-between gap-3 my-auto py-1">
              <svg
                aria-hidden="true"
                viewBox="0 0 44 32"
                className="h-7 w-10 sm:h-8 sm:w-11 shrink-0"
              >
                <rect
                  x="1"
                  y="1"
                  width="42"
                  height="30"
                  rx="5"
                  fill={isPhysical ? '#D4AF37' : '#CBD5E1'}
                  fillOpacity={isPhysical ? '0.92' : '0.82'}
                  stroke="rgba(255,255,255,0.35)"
                  strokeWidth="1"
                />
                <path
                  d="M15 1v30M29 1v30M1 11h14M29 11h14M1 21h14M29 21h14"
                  stroke="rgba(15,23,42,0.35)"
                  strokeWidth="1"
                  fill="none"
                />
              </svg>

              {(isFrozen || isCancelled) && (
                <span className="inline-flex items-center gap-1 rounded border border-white/30 bg-slate-950/75 px-2 py-0.5 text-[10px] font-semibold tracking-wider uppercase text-white">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  {model.status}
                </span>
              )}
            </div>

            {/* Masked PAN */}
            <div className="relative z-10 space-y-3">
              <div
                data-testid="card-preview-pan"
                className={`font-mono text-base sm:text-[18px] tracking-[0.16em] text-white/95 ${
                  isFrozen || isCancelled ? 'opacity-70' : ''
                }`}
              >
                {model.maskedPan}
              </div>

              {/* Bottom row: Cardholder Name, Expiry, Network Logo */}
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[9px] font-medium uppercase tracking-[0.14em] text-slate-400">
                    Cardholder
                  </div>
                  <div
                    data-testid="card-preview-holder"
                    className="mt-0.5 truncate text-xs sm:text-[13px] font-semibold uppercase tracking-wider text-white"
                  >
                    {model.cardholderName}
                  </div>
                </div>

                <div className="shrink-0">
                  <div className="text-[9px] font-medium uppercase tracking-[0.14em] text-slate-400">
                    Valid Thru
                  </div>
                  <div
                    data-testid="card-preview-expiry"
                    className="mt-0.5 font-mono text-xs sm:text-[13px] font-semibold text-white"
                  >
                    {model.expiry}
                  </div>
                </div>

                <div
                  data-testid="card-preview-network"
                  className="shrink-0 flex items-center justify-end pl-1"
                >
                  {model.brand === 'VISA' ? (
                    <span className="text-lg sm:text-xl font-black italic tracking-tight text-white leading-none">
                      VISA
                    </span>
                  ) : (
                    <div className="flex flex-col items-end">
                      <svg aria-hidden="true" viewBox="0 0 42 26" className="h-6 w-10">
                        <circle cx="15" cy="13" r="10.5" fill="#EB001B" />
                        <circle cx="27" cy="13" r="10.5" fill="#F79E1B" fillOpacity="0.88" />
                      </svg>
                      <span className="text-[8px] font-semibold lowercase tracking-wide text-slate-200 -mt-0.5">
                        mastercard
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Structured Details & Controls */}
        <div className="w-full flex-1 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500">Cardholder</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900 truncate">
                {model.cardholderName}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500">Spending Limit</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900 font-mono">
                {model.spendingLimitDisplay}
              </div>
              <div className="text-[11px] text-slate-500">
                {formatIntervalLabel(model.spendingInterval)} cycle
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500">Funding Wallet</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900">
                {model.currency} Wallet
              </div>
              {model.walletAvailableDisplay && (
                <div className="text-[11px] text-slate-500 font-mono">
                  {model.walletAvailableDisplay} available
                </div>
              )}
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500">Network & Format</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900">
                {model.brand === 'VISA' ? 'Visa' : 'Mastercard'}
              </div>
              <div className="text-[11px] text-slate-500">
                {model.cardType === 'VIRTUAL' ? 'Virtual card' : 'Physical card'}
              </div>
            </div>
          </div>

          {model.mode === 'ISSUED' && model.cardId && model.status !== 'CANCELLED' && onUpdateStatus && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {model.status === 'ACTIVE' ? (
                <button
                  type="button"
                  disabled={submittingAction === `card_status_${model.cardId}_FROZEN`}
                  onClick={() => onUpdateStatus(model.cardId!, 'FROZEN')}
                  className="rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-60 text-slate-700 px-3 py-1.5 text-xs font-semibold"
                >
                  {submittingAction === `card_status_${model.cardId}_FROZEN` ? 'Freezing...' : 'Freeze Card'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submittingAction === `card_status_${model.cardId}_ACTIVE`}
                  onClick={() => onUpdateStatus(model.cardId!, 'ACTIVE')}
                  className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-3 py-1.5 text-xs font-semibold"
                >
                  {submittingAction === `card_status_${model.cardId}_ACTIVE` ? 'Unfreezing...' : 'Unfreeze Card'}
                </button>
              )}
              <button
                type="button"
                disabled={submittingAction === `card_status_${model.cardId}_CANCELLED`}
                onClick={() => onUpdateStatus(model.cardId!, 'CANCELLED')}
                className="rounded-lg border border-rose-200 hover:bg-rose-50 disabled:opacity-60 text-rose-700 px-3 py-1.5 text-xs font-semibold"
              >
                {submittingAction === `card_status_${model.cardId}_CANCELLED` ? 'Cancelling...' : 'Cancel Card'}
              </button>
            </div>
          )}

          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span>Full card numbers and security codes stay masked for PCI-DSS protection.</span>
          </div>
        </div>
      </div>
    </div>
  );
};
