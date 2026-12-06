import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import {
  countryCodeToFlag,
  resolveCountryPickerPresentation,
  sortAndFilterCountryOptions,
  type CountrySelectOption,
} from '../utils/countrySelect';
import { detectPreviewDevice, type PreviewDeviceMode } from '../utils/devicePreview';

export type { CountrySelectOption };
export { countryCodeToFlag, formatCountryRailSubtitle } from '../utils/countrySelect';

interface CountrySelectSheetProps {
  id?: string;
  value: string;
  options: CountrySelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  placeholder?: string;
  title?: string;
  globalGroupLabel?: string;
  triggerClassName?: string;
  ariaLabel?: string;
  deviceMode?: 'auto' | PreviewDeviceMode;
}

export function CountrySelectSheet({
  id,
  value,
  options,
  onChange,
  disabled = false,
  loading = false,
  loadingLabel = 'Loading country directory...',
  placeholder = 'Select country',
  title = 'Select country',
  globalGroupLabel = 'Global Clearing',
  triggerClassName,
  ariaLabel,
  deviceMode = 'auto',
}: CountrySelectSheetProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [viewportInfo, setViewportInfo] = useState<{
    device: PreviewDeviceMode;
    width: number;
  }>(() => ({
    device: detectPreviewDevice(),
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
  }));
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [keyboardNav, setKeyboardNav] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const selectedRowRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dragStartYRef = useRef<number | null>(null);

  useEffect(() => {
    const updateViewport = () => {
      setViewportInfo({
        device: detectPreviewDevice(),
        width: typeof window !== 'undefined' ? window.innerWidth : 1280,
      });
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    const coarseMql =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;
    coarseMql?.addEventListener?.('change', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      coarseMql?.removeEventListener?.('change', updateViewport);
    };
  }, []);

  const resolvedDevice: PreviewDeviceMode =
    deviceMode === 'auto' ? viewportInfo.device : deviceMode;

  const presentation = useMemo(
    () => resolveCountryPickerPresentation(resolvedDevice, viewportInfo.width),
    [resolvedDevice, viewportInfo.width]
  );

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const { primary, global } = useMemo(
    () => sortAndFilterCountryOptions(options, query),
    [options, query]
  );

  const flatMatches = useMemo(() => [...primary, ...global], [primary, global]);
  const totalMatches = flatMatches.length;

  useEffect(() => {
    if (!open) return;
    setDragOffsetY(0);
    setKeyboardNav(false);
    const selectedIdx = flatMatches.findIndex((o) => o.value === value);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : flatMatches.length > 0 ? 0 : -1);
  }, [open, flatMatches.length]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const timer = window.setTimeout(() => {
      if (presentation.autoFocusSearch) {
        searchInputRef.current?.focus();
      }
      selectedRowRef.current?.scrollIntoView({ block: 'nearest' });
    }, 30);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timer);
    };
  }, [open, presentation.autoFocusSearch]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  function handleOpen() {
    if (disabled) return;
    setQuery('');
    setDragOffsetY(0);
    setOpen(true);
  }

  function handleClose() {
    setOpen(false);
    setQuery('');
    setDragOffsetY(0);
    dragStartYRef.current = null;
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  }

  function handleSelect(nextValue: string) {
    onChange(nextValue);
    handleClose();
  }

  function handleListKeyDown(e: React.KeyboardEvent) {
    if (totalMatches === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setKeyboardNav(true);
      setActiveIndex((prev) => (prev + 1 < totalMatches ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setKeyboardNav(true);
      setActiveIndex((prev) => (prev - 1 >= 0 ? prev - 1 : totalMatches - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && flatMatches[activeIndex]) {
      e.preventDefault();
      handleSelect(flatMatches[activeIndex].value);
    }
  }

  function handleSheetTouchStart(e: React.TouchEvent) {
    if (presentation.variant !== 'bottom-sheet' || e.touches.length !== 1) return;
    dragStartYRef.current = e.touches[0].clientY;
  }

  function handleSheetTouchMove(e: React.TouchEvent) {
    if (presentation.variant !== 'bottom-sheet' || dragStartYRef.current === null) return;
    const delta = e.touches[0].clientY - dragStartYRef.current;
    setDragOffsetY(delta > 0 ? delta : 0);
  }

  function handleSheetTouchEnd() {
    if (presentation.variant !== 'bottom-sheet') return;
    if (dragOffsetY > 84) {
      handleClose();
      return;
    }
    dragStartYRef.current = null;
    setDragOffsetY(0);
  }

  optionRefs.current = [];
  let runningIndex = 0;

  const renderRow = (opt: CountrySelectOption) => {
    const idx = runningIndex++;
    const isSelected = opt.value === value;
    const isKeyboardFocused =
      presentation.variant === 'modal' && keyboardNav && idx === activeIndex;
    const flag = countryCodeToFlag(opt.flagCode ?? opt.value);

    return (
      <button
        key={opt.value}
        ref={(el) => {
          optionRefs.current[idx] = el;
          if (isSelected) selectedRowRef.current = el;
        }}
        type="button"
        role="option"
        aria-selected={isSelected}
        onMouseEnter={() => {
          if (presentation.variant === 'modal') {
            setKeyboardNav(false);
            setActiveIndex(idx);
          }
        }}
        onClick={() => handleSelect(opt.value)}
        className={`w-full px-3.5 py-3 min-h-[56px] rounded-xl flex items-center gap-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
          isSelected
            ? 'bg-blue-500/15 ring-1 ring-inset ring-blue-400/45'
            : isKeyboardFocused
            ? 'bg-slate-800/90 ring-1 ring-inset ring-slate-600'
            : 'hover:bg-slate-800/75 active:bg-slate-800'
        }`}
      >
        <span
          aria-hidden="true"
          className="w-7 text-xl leading-none text-center shrink-0 select-none"
        >
          {flag}
        </span>

        <span className="flex-1 min-w-0 pr-2">
          <span
            className={`block text-[15px] leading-snug break-words whitespace-normal ${
              isSelected ? 'font-semibold text-white' : 'font-medium text-slate-100'
            }`}
          >
            {opt.name}
          </span>
          {opt.subtitle && (
            <span className="block text-xs leading-normal text-slate-400 mt-0.5 [font-variant-numeric:tabular-nums]">
              {opt.subtitle}
            </span>
          )}
        </span>

        <span className="w-6 shrink-0 flex items-center justify-end" aria-hidden="true">
          {isSelected && <Check className="w-4 h-4 text-blue-400" strokeWidth={2.5} />}
        </span>
      </button>
    );
  };

  const isBottomSheet = presentation.variant === 'bottom-sheet';
  const gridClassName =
    presentation.columns === 2
      ? 'grid grid-cols-1 md:grid-cols-2 gap-1.5'
      : 'space-y-1';

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={handleOpen}
        className={
          triggerClassName ||
          'w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-lg bg-white text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 flex items-center justify-between gap-2 text-left focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors'
        }
      >
        <span className="flex items-center gap-2.5 min-w-0 flex-1">
          {loading && !selectedOption ? (
            <span className="text-slate-400 truncate">{loadingLabel}</span>
          ) : selectedOption ? (
            <>
              <span aria-hidden="true" className="text-base leading-none shrink-0">
                {countryCodeToFlag(selectedOption.flagCode ?? selectedOption.value)}
              </span>
              <span className="min-w-0 truncate">
                <span className="font-medium text-slate-900">{selectedOption.name}</span>
                {selectedOption.subtitle && (
                  <span className="text-slate-500 text-xs ml-1.5">
                    ({selectedOption.subtitle})
                  </span>
                )}
              </span>
            </>
          ) : (
            <span className="text-slate-500 truncate">{placeholder}</span>
          )}
        </span>
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="country-picker-backdrop"
            data-device-mode={presentation.device}
            data-picker-variant={presentation.variant}
            className={`fixed inset-0 z-50 flex justify-center bg-slate-950/75 backdrop-blur-sm ${
              isBottomSheet ? 'items-end p-0' : 'items-center p-4 sm:p-6'
            }`}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={(e) => {
              if (e.target === e.currentTarget) handleClose();
            }}
            onKeyDown={handleListKeyDown}
          >
            <div
              data-testid="country-picker-surface"
              style={
                isBottomSheet && dragOffsetY > 0
                  ? { transform: `translateY(${dragOffsetY}px)` }
                  : undefined
              }
              className={
                isBottomSheet
                  ? 'w-full max-w-lg min-h-[58dvh] max-h-[82dvh] flex flex-col rounded-t-3xl bg-slate-900 text-slate-100 border-t border-x border-slate-800 shadow-2xl overflow-hidden transition-transform duration-150'
                  : 'w-full max-w-2xl h-[min(78vh,640px)] flex flex-col rounded-2xl bg-slate-900 text-slate-100 border border-slate-800 shadow-2xl overflow-hidden'
              }
            >
              {/* Mobile-only Drag Handle */}
              {presentation.showDragHandle && (
                <div
                  data-testid="country-picker-drag-handle"
                  className="pt-3 pb-1 flex justify-center shrink-0 touch-none cursor-grab active:cursor-grabbing"
                  onTouchStart={handleSheetTouchStart}
                  onTouchMove={handleSheetTouchMove}
                  onTouchEnd={handleSheetTouchEnd}
                >
                  <div className="w-10 h-1.5 rounded-full bg-slate-700" aria-hidden="true" />
                </div>
              )}

              {/* Header */}
              <div
                className={`flex items-center justify-between gap-3 shrink-0 ${
                  isBottomSheet
                    ? 'px-5 pt-2 pb-3'
                    : 'px-6 pt-5 pb-4'
                }`}
                onTouchStart={isBottomSheet ? handleSheetTouchStart : undefined}
                onTouchMove={isBottomSheet ? handleSheetTouchMove : undefined}
                onTouchEnd={isBottomSheet ? handleSheetTouchEnd : undefined}
              >
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold tracking-tight text-white">
                    {title}
                  </h2>
                  {!isBottomSheet && (
                    <p className="text-xs text-slate-400 mt-0.5 [font-variant-numeric:tabular-nums]">
                      Choose a supported country or clearing rail
                      {totalMatches > 0 ? ` · ${totalMatches} available` : ''}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Close country selector"
                  onClick={handleClose}
                  className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Sticky Search Bar */}
              <div
                className={`border-b border-slate-800 shrink-0 ${
                  isBottomSheet ? 'px-5 pb-3.5' : 'px-6 pb-4'
                }`}
              >
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    inputMode="search"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setActiveIndex(0);
                    }}
                    placeholder="Search country or currency..."
                    aria-label="Search country"
                    className="w-full pl-10 pr-10 py-2.5 min-h-[44px] rounded-xl bg-slate-950/70 border border-slate-700/90 text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                  {query && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => {
                        setQuery('');
                        setActiveIndex(0);
                        searchInputRef.current?.focus();
                      }}
                      className="min-w-[40px] min-h-[40px] absolute right-0.5 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable Country Directory */}
              <div
                role="listbox"
                aria-label={title}
                className={`flex-1 overflow-y-auto overscroll-contain scroll-py-2.5 ${
                  isBottomSheet
                    ? 'px-3 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))]'
                    : 'px-4 py-3.5'
                }`}
              >
                {loading && options.length === 0 ? (
                  <div className="py-12 text-center text-sm text-slate-400">{loadingLabel}</div>
                ) : totalMatches === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <p className="text-sm text-slate-300">
                      No countries match &ldquo;{query.trim()}&rdquo;
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        searchInputRef.current?.focus();
                      }}
                      className="text-xs font-medium text-blue-400 hover:text-blue-300 underline underline-offset-4 py-1 px-2"
                    >
                      Clear search
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {primary.length > 0 && (
                      <div className={gridClassName}>{primary.map(renderRow)}</div>
                    )}
                    {global.length > 0 && (
                      <div
                        className={
                          primary.length > 0
                            ? 'pt-3.5 border-t border-slate-800 space-y-2'
                            : 'space-y-2'
                        }
                      >
                        <div className="px-3 text-xs font-medium text-slate-400">
                          {globalGroupLabel}
                        </div>
                        <div className={gridClassName}>{global.map(renderRow)}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Desktop Keyboard Navigation Footer */}
              {presentation.showKeyboardHints && (
                <div
                  data-testid="country-picker-desktop-footer"
                  className="px-6 py-3 border-t border-slate-800 bg-slate-900/95 flex items-center justify-between gap-4 text-xs text-slate-400 shrink-0 [font-variant-numeric:tabular-nums]"
                >
                  <span>↑↓ Navigate · Enter Select · Esc Close</span>
                  <span>
                    {totalMatches} {totalMatches === 1 ? 'country' : 'countries'}
                  </span>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
