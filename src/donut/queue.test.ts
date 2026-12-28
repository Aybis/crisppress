import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQueue, isSuccess, Tally } from './queue';

test('runs one at a time, keeps going after a failure, and accepts more files mid-run', async () => {
  let running = 0;
  let last!: Tally;
  const queue = createQueue(
    async (path) => {
      assert.equal(++running, 1);
      await Promise.resolve();
      running--;
      if (path === '/a/bad.png') throw 'bad.png: read only';
      return path === '/a/tiny.png' ? { status: 'notSmaller' } : { status: 'saved', output: path, savedBytes: 10 };
    },
    (tally) => (last = tally)
  );
  queue.add('jpg', ['/a/bad.png', '/a/doc.pdf', '/a/one.png']);
  queue.add('compress', ['/a/tiny.png']);
  await queue.idle();
  assert.deepEqual(last, {
    total: 3,
    done: 3,
    saved: 1,
    savedBytes: 10,
    small: 1,
    failed: ['bad.png: read only'],
    skipped: ['doc.pdf'],
  });
  // once idle, the next drop is a new batch
  queue.add('jpg', ['/a/one.png']);
  await queue.idle();
  assert.equal(last.total, 1);
});

test('success needs a saved file and no failure', () => {
  const tally = (patch: Partial<Tally>): Tally => ({ total: 1, done: 1, saved: 0, savedBytes: 0, small: 0, failed: [], skipped: [], ...patch });
  assert.equal(isSuccess(tally({ saved: 2, skipped: ['doc.pdf'] })), true);
  assert.equal(isSuccess(tally({ saved: 1, failed: ['x.png: read only'] })), false);
  assert.equal(isSuccess(tally({ small: 1 })), false);
  assert.equal(isSuccess(tally({ skipped: ['doc.pdf'] })), false);
});
