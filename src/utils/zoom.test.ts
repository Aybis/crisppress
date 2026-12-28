import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clampView, FIT, zoomAt } from './zoom';

const pane = { width: 800, height: 600 };

test('the point under the cursor stays put while zooming', () => {
  assert.deepEqual(zoomAt(FIT, 2, 100, -50, pane), { scale: 2, x: -100, y: 50 });
});

test('zooming back to fit recentres', () => {
  assert.deepEqual(zoomAt({ scale: 4, x: 900, y: -700 }, 0.2, 10, 10, pane), FIT);
});

test('panning stops at the edges', () => {
  assert.deepEqual(clampView({ scale: 2, x: 9999, y: -9999 }, pane), { scale: 2, x: 400, y: -300 });
});
