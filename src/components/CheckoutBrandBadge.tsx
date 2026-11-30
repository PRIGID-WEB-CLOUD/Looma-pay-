import React from 'react';
import {
  Store,
  ShoppingBag,
  Coffee,
  Briefcase,
  Globe,
  Laptop,
  Building2,
  Sparkles,
} from 'lucide-react';

export type CheckoutIconKey =
  | 'initials'
  | 'store'
  | 'shopping-bag'
  | 'coffee'
  | 'briefcase'
  | 'globe'
  | 'laptop'
  | 'building'
  | 'sparkles';

export type CheckoutAccentKey = 'slate' | 'blue' | 'emerald' | 'indigo' | 'amber' | 'rose';

export const CHECKOUT_ICON_OPTIONS: { key: CheckoutIconKey; label: string }[] = [
  { key: 'initials', label: 'Initials' },
  { key: 'store', label: 'Store' },
  { key: 'shopping-bag', label: 'Bag' },
  { key: 'coffee', label: 'Cafe' },
  { key: 'briefcase', label: 'Agency' },
  { key: 'globe', label: 'Global' },
  { key: 'laptop', label: 'Digital' },
  { key: 'building', label: 'Company' },
];

export const CHECKOUT_ACCENT_OPTIONS: { key: CheckoutAccentKey; label: string; bgClass: string; swatchClass: string }[] = [
  { key: 'slate', label: 'Charcoal', bgClass: 'bg-slate-900 text-white', swatchClass: 'bg-slate-900' },
  { key: 'blue', label: 'Royal Blue', bgClass: 'bg-blue-600 text-white', swatchClass: 'bg-blue-600' },
  { key: 'emerald', label: 'Emerald', bgClass: 'bg-emerald-600 text-white', swatchClass: 'bg-emerald-600' },
  { key: 'indigo', label: 'Indigo', bgClass: 'bg-indigo-600 text-white', swatchClass: 'bg-indigo-600' },
  { key: 'amber', label: 'Amber', bgClass: 'bg-amber-600 text-white', swatchClass: 'bg-amber-600' },
  { key: 'rose', label: 'Rose', bgClass: 'bg-rose-600 text-white', swatchClass: 'bg-rose-600' },
];

export function getBrandInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'LP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function renderCheckoutIconGlyph(icon: string | undefined, className: string): React.ReactNode | null {
  switch (icon) {
    case 'store':
      return <Store className={className} />;
    case 'shopping-bag':
      return <ShoppingBag className={className} />;
    case 'coffee':
      return <Coffee className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'laptop':
      return <Laptop className={className} />;
    case 'building':
      return <Building2 className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    default:
      return null;
  }
}

interface CheckoutBrandBadgeProps {
  name: string;
  icon?: string;
  accent?: string;
  logoUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const CheckoutBrandBadge: React.FC<CheckoutBrandBadgeProps> = ({
  name,
  icon = 'initials',
  accent = 'slate',
  logoUrl,
  size = 'md',
}) => {
  const [imgFailed, setImgFailed] = React.useState(false);

  React.useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  const accentEntry =
    CHECKOUT_ACCENT_OPTIONS.find((opt) => opt.key === accent) || CHECKOUT_ACCENT_OPTIONS[0];

  const boxSize =
    size === 'sm'
      ? 'w-8 h-8 rounded-lg text-xs'
      : size === 'lg'
      ? 'w-11 h-11 rounded-xl text-sm'
      : 'w-9 h-9 rounded-lg text-xs';

  const iconSize = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-5 h-5' : 'w-4 h-4';
  const glyph = renderCheckoutIconGlyph(icon, iconSize);
  const showLogo = Boolean(logoUrl && logoUrl.trim() && !imgFailed);

  return (
    <div
      className={`${boxSize} ${
        showLogo ? 'bg-white border border-slate-200' : accentEntry.bgClass
      } font-bold flex items-center justify-center shrink-0 overflow-hidden`}
      aria-hidden="true"
    >
      {showLogo ? (
        <img
          src={logoUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        glyph || getBrandInitials(name)
      )}
    </div>
  );
};
