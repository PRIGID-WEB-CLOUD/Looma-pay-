import React from 'react';

export const SESSION_RESTORE_MIN_DURATION_MS = 2400;

interface SessionRestoreOrbitLoaderProps {
  label?: string;
}

export const SessionRestoreOrbitLoader: React.FC<SessionRestoreOrbitLoaderProps> = ({
  label = 'Restoring session',
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className="min-h-screen bg-slate-50 flex items-center justify-center p-6"
    >
      <div className="relative w-32 h-32 flex items-center justify-center animate-looma-fade">
        {/* Outer static orbit track */}
        <svg
          viewBox="0 0 128 128"
          className="absolute inset-0 w-full h-full"
          aria-hidden="true"
        >
          <circle
            cx="64"
            cy="64"
            r="56"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            className="text-slate-200"
          />
          <circle
            cx="64"
            cy="64"
            r="42"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="3 5"
            className="text-slate-300/70"
          />
        </svg>

        {/* Primary rotating orbit arc + cobalt satellite */}
        <svg
          viewBox="0 0 128 128"
          className="absolute inset-0 w-full h-full animate-looma-orbit"
          aria-hidden="true"
        >
          <defs>
            <linearGradient
              id="loomaOrbitArc"
              gradientUnits="userSpaceOnUse"
              x1="64"
              y1="8"
              x2="120"
              y2="64"
            >
              <stop offset="0%" stopColor="#2563EB" stopOpacity="0" />
              <stop offset="55%" stopColor="#2563EB" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#2563EB" stopOpacity="1" />
            </linearGradient>
          </defs>
          <path
            d="M 64 8 A 56 56 0 0 1 120 64"
            fill="none"
            stroke="url(#loomaOrbitArc)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <circle cx="120" cy="64" r="4.5" fill="#2563EB" />
          <circle cx="120" cy="64" r="8.5" fill="#2563EB" fillOpacity="0.18" />
        </svg>

        {/* Secondary counter-rotating emerald satellite on inner orbit */}
        <svg
          viewBox="0 0 128 128"
          className="absolute inset-0 w-full h-full animate-looma-orbit-reverse"
          aria-hidden="true"
        >
          <circle cx="22" cy="64" r="3" fill="#10B981" />
          <circle cx="22" cy="64" r="6" fill="#10B981" fillOpacity="0.16" />
        </svg>

        {/* Centered Looma Pay Logo */}
        <div className="relative z-10 w-14 h-14 rounded-2xl bg-slate-900 shadow-lg shadow-slate-900/15 ring-4 ring-white flex items-center justify-center overflow-hidden">
          <img
            src="/looma-logo.svg"
            alt="Looma Pay"
            className="w-14 h-14 select-none"
          />
        </div>
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
};
