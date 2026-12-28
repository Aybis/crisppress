import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cropRect, photoPixels } from './photo';
import { DEFAULT_OPTIONS } from './types';

test('cm sizes convert at the chosen DPI', () => {
  assert.deepEqual(photoPixels(DEFAULT_OPTIONS), { width: 354, height: 472 });
  assert.deepEqual(photoPixels({ ...DEFAULT_OPTIONS, photoUnit: 'px', photoWidth: 0, photoHeight: 500 }), {
    width: 16,
    height: 500,
  });
});

// Same cases as the Rust tests, so preview and export cannot drift apart.
test('crop rectangle matches the engine', () => {
  const src = { width: 1000, height: 1000 };
  assert.deepEqual(cropRect(src, { width: 354, height: 472 }, 1, 0.5, 0.5), { x: 125, y: 0, width: 750, height: 1000 });
  assert.deepEqual(cropRect(src, { width: 354, height: 472 }, 2, 0, 1), { x: 0, y: 500, width: 375, height: 500 });
  assert.deepEqual(cropRect(src, { width: 100, height: 100 }, 0, 9, -9), { x: 0, y: 0, width: 1000, height: 1000 });
});
