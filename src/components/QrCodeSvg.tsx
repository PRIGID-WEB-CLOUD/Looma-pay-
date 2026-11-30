import React, { useMemo } from 'react';
import { buildQrMatrix } from '../utils/url';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
  className?: string;
}

/**
 * Deterministic crisp inline SVG QR code rendered directly from the live app-domain URL.
 * Zero external image hosts or third-party dependencies.
 */
export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 136,
  label = 'Payment QR code',
  className = '',
}) => {
  const matrix = useMemo(() => buildQrMatrix(value || '/', 21), [value]);
  const quietZone = 2;
  const dim = matrix.length + quietZone * 2;

  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${dim} ${dim}`}
      shapeRendering="crispEdges"
      className={`block bg-white rounded-lg ${className}`}
    >
      <rect x={0} y={0} width={dim} height={dim} fill="#ffffff" />
      {matrix.map((row, r) =>
        row.map((filled, c) =>
          filled ? (
            <rect
              key={`${r}-${c}`}
              x={c + quietZone}
              y={r + quietZone}
              width={1}
              height={1}
              fill="#0f172a"
            />
          ) : null
        )
      )}
    </svg>
  );
};

export default QrCodeSvg;
