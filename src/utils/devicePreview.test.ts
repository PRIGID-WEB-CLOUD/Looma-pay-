import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPreviewDevice } from './devicePreview';

test('detectPreviewDevice returns mobile for narrow viewports under 768px', () => {
  assert.equal(detectPreviewDevice({ viewportWidth: 390, userAgent: 'Mozilla/5.0' }), 'mobile');
  assert.equal(detectPreviewDevice({ viewportWidth: 767, userAgent: 'Mozilla/5.0' }), 'mobile');
});

test('detectPreviewDevice returns desktop for standard desktop viewports', () => {
  assert.equal(
    detectPreviewDevice({
      viewportWidth: 1440,
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      hasCoarsePointer: false,
    }),
    'desktop'
  );
  assert.equal(
    detectPreviewDevice({
      viewportWidth: 768,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      hasCoarsePointer: false,
    }),
    'desktop'
  );
});

test('detectPreviewDevice detects mobile user agent or coarse touch tablet widths', () => {
  assert.equal(
    detectPreviewDevice({
      viewportWidth: 820,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148',
    }),
    'mobile'
  );
  assert.equal(
    detectPreviewDevice({
      viewportWidth: 850,
      userAgent: 'Mozilla/5.0',
      hasCoarsePointer: true,
    }),
    'mobile'
  );
  assert.equal(
    detectPreviewDevice({
      viewportWidth: 1280,
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile',
    }),
    'desktop'
  );
});
