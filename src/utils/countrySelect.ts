import type { PreviewDeviceMode } from './devicePreview';

export interface CountrySelectOption {
  value: string;
  name: string;
  subtitle?: string;
  flagCode?: string;
  group?: 'primary' | 'global';
  searchKeywords?: string;
}

export interface CountryPickerPresentation {
  device: PreviewDeviceMode;
  variant: 'bottom-sheet' | 'modal';
  showDragHandle: boolean;
  columns: 1 | 2;
  autoFocusSearch: boolean;
  showKeyboardHints: boolean;
}

export function resolveCountryPickerPresentation(
  device: PreviewDeviceMode,
  viewportWidth?: number
): CountryPickerPresentation {
  if (device === 'mobile') {
    return {
      device: 'mobile',
      variant: 'bottom-sheet',
      showDragHandle: true,
      columns: 1,
      autoFocusSearch: false,
      showKeyboardHints: false,
    };
  }

  const columns: 1 | 2 =
    typeof viewportWidth === 'number' && Number.isFinite(viewportWidth) && viewportWidth < 768
      ? 1
      : 2;

  return {
    device: 'desktop',
    variant: 'modal',
    showDragHandle: false,
    columns,
    autoFocusSearch: true,
    showKeyboardHints: true,
  };
}

const SPECIAL_FLAG_MAP: Record<string, string> = {
  GLOBAL_US: 'US',
  GLOBAL_UK: 'GB',
  GLOBAL_EU: 'EU',
};

/**
 * Converts a 2-letter ISO 3166-1 alpha-2 country code (e.g. "AO", "GH", "CD")
 * into its Unicode flag emoji. Returns a globe symbol for non-ISO rail codes like "INTL".
 */
export function countryCodeToFlag(code?: string): string {
  if (!code) return '🌐';
  const raw = code.trim().toUpperCase();
  const normalized = SPECIAL_FLAG_MAP[raw] ?? raw;
  if (!/^[A-Z]{2}$/.test(normalized)) return '🌐';
  return String.fromCodePoint(
    0x1f1e6 + (normalized.charCodeAt(0) - 65),
    0x1f1e6 + (normalized.charCodeAt(1) - 65)
  );
}

/**
 * Formats bank or wallet counts with proper singular/plural phrasing and clean typographic separator.
 */
export function formatCountryRailSubtitle(params: {
  currency?: string;
  count?: number;
  unit?: 'bank' | 'wallet' | 'provider';
  callingCode?: string;
}): string {
  const parts: string[] = [];
  if (params.currency) parts.push(params.currency.toUpperCase());
  if (params.callingCode) parts.push(params.callingCode);
  if (typeof params.count === 'number' && params.unit) {
    const label = params.count === 1 ? params.unit : `${params.unit}s`;
    parts.push(`${params.count} ${label}`);
  }
  return parts.join(' · ');
}

/**
 * Sorts country options strictly alphabetically by name within each group
 * (primary African directory first A-Z, then optional global clearing rails A-Z)
 * and filters by search query across country name, code, subtitle, and keywords.
 */
export function sortAndFilterCountryOptions(
  options: CountrySelectOption[],
  query: string
): { primary: CountrySelectOption[]; global: CountrySelectOption[] } {
  const q = query.trim().toLowerCase();
  const matches = (opt: CountrySelectOption): boolean => {
    if (!q) return true;
    const haystack = [opt.name, opt.value, opt.subtitle || '', opt.searchKeywords || '']
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  };

  const primary = options
    .filter((o) => o.group !== 'global' && matches(o))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

  const global = options
    .filter((o) => o.group === 'global' && matches(o))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

  return { primary, global };
}
