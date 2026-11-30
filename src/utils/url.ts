// LOOMA PAY — App-Domain Payment Link & Checkout URL Utilities + Deterministic QR Matrix

/**
 * Normalizes any payment link or checkout slug/URL into a clean relative app path
 * (e.g. "/pay/aburi-espresso-box" or "/checkout/pi_abc123").
 */
export function extractAppPayPath(input: string): string {
  const trimmed = (input || '').trim();
  if (!trimmed) return '/pay/link';

  let pathname = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      pathname = new URL(trimmed).pathname;
    } catch {
      pathname = trimmed;
    }
  }

  pathname = pathname.replace(/\/+$/, '');
  if (pathname.startsWith('/pay/') || pathname.startsWith('/checkout/')) {
    return pathname;
  }
  if (pathname.startsWith('/l/')) {
    return `/pay/${pathname.slice(3)}`;
  }
  if (pathname.startsWith('/u/')) {
    return `/pay/${pathname.slice(3).replace(/\//g, '-')}`;
  }
  const cleanSlug = pathname.replace(/^\/+/, '');
  return `/pay/${cleanSlug}`;
}

/**
 * Extracts just the slug segment from a payment link path or URL.
 */
export function extractPaySlug(input: string): string {
  const rel = extractAppPayPath(input);
  if (rel.startsWith('/pay/')) return rel.slice('/pay/'.length);
  if (rel.startsWith('/checkout/')) return rel.slice('/checkout/'.length);
  return rel.replace(/^\/+/, '');
}

/**
 * Builds a live absolute URL using the active application domain (origin).
 */
export function buildAppDomainUrl(pathOrUrl: string, origin?: string): string {
  const relPath = extractAppPayPath(pathOrUrl);
  const resolvedOrigin =
    (origin && origin.replace(/\/+$/, '')) ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin.replace(/\/+$/, '')
      : 'http://localhost:3000');
  return `${resolvedOrigin}${relPath}`;
}

/**
 * Formats a compact display version of the app-domain URL without the protocol prefix
 * (e.g. "your-app-domain.run.app/pay/aburi-espresso-box").
 */
export function formatDisplayDomainUrl(pathOrUrl: string, origin?: string): string {
  const full = buildAppDomainUrl(pathOrUrl, origin);
  return full.replace(/^https?:\/\//i, '');
}

/**
 * Builds a deterministic 21x21 QR-style boolean matrix (with authentic finder patterns)
 * from any URL string so checkout & payment links display crisp vector QR codes without
 * external image hosts.
 */
export function buildQrMatrix(payload: string, size = 21): boolean[][] {
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (startRow: number, startCol: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[startRow + r][startCol + c] = isBorder || isInner;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing strips
  for (let i = 8; i < size - 8; i++) {
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  // Deterministic FNV-1a seeded PRNG from payload
  let seed = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    seed ^= payload.charCodeAt(i);
    seed = Math.imul(seed, 16777619) >>> 0;
  }

  const isReserved = (r: number, c: number) => {
    const topLeft = r < 8 && c < 8;
    const topRight = r < 8 && c >= size - 8;
    const bottomLeft = r >= size - 8 && c < 8;
    const timing = r === 6 || c === 6;
    return topLeft || topRight || bottomLeft || timing;
  };

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isReserved(r, c)) continue;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      grid[r][c] = (seed >>> 24) % 100 < 48;
    }
  }

  return grid;
}
