export type PreviewDeviceMode = 'desktop' | 'mobile';

export interface DeviceDetectionInput {
  viewportWidth?: number;
  userAgent?: string;
  hasCoarsePointer?: boolean;
}

const MOBILE_UA_REGEX =
  /Android|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i;

export function detectPreviewDevice(input: DeviceDetectionInput = {}): PreviewDeviceMode {
  const width =
    typeof input.viewportWidth === 'number' && Number.isFinite(input.viewportWidth)
      ? input.viewportWidth
      : typeof window !== 'undefined'
      ? window.innerWidth
      : 1280;

  if (width < 768) {
    return 'mobile';
  }

  const ua =
    typeof input.userAgent === 'string'
      ? input.userAgent
      : typeof navigator !== 'undefined'
      ? navigator.userAgent || ''
      : '';

  const coarse =
    typeof input.hasCoarsePointer === 'boolean'
      ? input.hasCoarsePointer
      : typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;

  if (MOBILE_UA_REGEX.test(ua) && width < 1024) {
    return 'mobile';
  }

  if (coarse && width < 900) {
    return 'mobile';
  }

  return 'desktop';
}
