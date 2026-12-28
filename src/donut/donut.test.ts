import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sliceAt } from './hit';
import { jobFor } from './slices';

test('hit test', () => {
  const at = (x: number, y: number) => sliceAt(x, y, 320);
  assert.deepEqual(
    [at(160, 30), at(270, 95), at(270, 225), at(160, 290), at(50, 225), at(50, 95)],
    ['jpg', 'png', 'webp', 'pdf', 'compress', 'photo']
  );
  assert.equal(at(160, 160), null); // centre cancels
  assert.equal(at(5, 5), null); // corner
});

test('jobs', () => {
  assert.equal(jobFor('webp', '/a/x.png')!.options.format, 'webp');
  const photo = jobFor('photo', '/a/x.png')!.options;
  assert.deepEqual(
    [photo.format, photo.resizeMode, photo.photoWidth, photo.photoHeight, photo.photoUnit, photo.dpi, photo.cropZoom, photo.cropX, photo.cropY],
    ['jpg', 'photo', 3, 4, 'cm', 300, 1, 0.5, 0.5]
  );
  const fmt = (p: string) => jobFor('compress', p)?.options.format;
  assert.deepEqual(
    ['a.PNG', 'a.jpeg', 'a.tif', 'IMG_1.HEIC', 'a.psd', 'a.svg'].map(fmt),
    ['png', 'jpeg', 'tiff', 'jpg', 'png', 'png']
  );
  assert.equal(jobFor('compress', 'a.png')!.skipIfNotSmaller, true);
  assert.equal(jobFor('jpg', 'a.png')!.skipIfNotSmaller, false);
  assert.equal(jobFor('jpg', 'doc.pdf'), null);
  assert.equal(jobFor('jpg', 'notes.txt'), null);
  assert.equal(jobFor('jpg', '/a/folder.png/noext'), null);
});
