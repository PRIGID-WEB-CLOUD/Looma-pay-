import React from 'react';

interface LoomaBrandMarkProps {
  label?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  tone?: 'dark' | 'light';
  showWordmark?: boolean;
  className?: string;
}

export const LoomaBrandMark: React.FC<LoomaBrandMarkProps> = ({
  label = 'Looma Pay',
  size = 'md',
  tone = 'dark',
  showWordmark = true,
  className = '',
}) => {
  const imgSize =
    size === 'xs'
      ? 'w-4 h-4 rounded-[4px]'
      : size === 'sm'
      ? 'w-6 h-6 rounded-md'
      : size === 'lg'
      ? 'w-9 h-9 rounded-xl'
      : 'w-7 h-7 rounded-lg';

  const textClass =
    size === 'xs'
      ? 'text-xs font-semibold'
      : size === 'sm'
      ? 'text-sm font-bold'
      : size === 'lg'
      ? 'text-lg font-bold'
      : 'text-base md:text-lg font-bold';

  const colorClass = tone === 'light' ? 'text-white' : 'text-slate-900';

  return (
    <span className={`inline-flex items-center gap-2.5 min-w-0 ${className}`}>
      <img
        src="/looma-logo.svg"
        alt=""
        aria-hidden="true"
        className={`${imgSize} shrink-0 select-none ${
          tone === 'light' ? 'ring-1 ring-white/15' : 'ring-1 ring-slate-200/80'
        }`}
      />
      {showWordmark && (
        <span className={`${textClass} tracking-tight ${colorClass} whitespace-nowrap truncate`}>
          {label}
        </span>
      )}
    </span>
  );
};
