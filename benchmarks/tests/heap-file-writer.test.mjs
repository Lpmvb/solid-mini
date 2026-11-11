import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { createHeapFileWriter } from '../shared/heap-file-writer.mjs';

function fixture(overrides = {}) {
  const saved = [], counts = { sync: 0, close: 0 };
  const fs = {
    writeSync(fd, data, offset, length) {
      const n = Math.min(3, length);
      saved.push(Buffer.from(data.subarray(offset, offset + n))); return n;
    },
    fsyncSync() { counts.sync++; },
    closeSync() { counts.close++; },
    ...overrides,
  };
  return { writer: createHeapFileWriter(fs, createHash('sha256'), 7, s => Buffer.from(s)), saved, counts };
}

test('partial writes preserve complete UTF-8 chunks and hash only the written file', () => {
  const { writer, saved, counts } = fixture();
  const input = ['{"snapshot":', '"\u4e2d\u6587"}'];
  input.forEach(s => writer.accept(s));
  const status = writer.finish(), expected = Buffer.from(input.join(''));
  assert.deepEqual(Buffer.concat(saved), expected);
  assert.equal(status.state, 'complete'); assert.equal(status.bytes, expected.length);
  assert.equal(status.chunks, 2);
  assert.equal(status.sha256, createHash('sha256').update(expected).digest('hex'));
  assert.deepEqual(writer.finish(), status); writer.accept('late');
  assert.deepEqual(writer.status(), status); assert.deepEqual(counts, { sync: 1, close: 1 });
});

test('a disk error after a partial write keeps the file failed and rejects later chunks', () => {
  let calls = 0;
  const { writer, counts } = fixture({ writeSync() { if (++calls === 2) throw new Error('disk full'); return 2; } });
  writer.accept('abcdef'); const failed = writer.status();
  assert.equal(failed.state, 'failed'); assert.equal(failed.bytes, 2); assert.equal(failed.chunks, 0);
  assert.equal(failed.sha256, undefined); assert.match(failed.error, /disk full/);
  writer.accept('late'); assert.deepEqual(writer.finish(), failed);
  assert.equal(counts.close, 1); assert.equal(calls, 2);
});

test('zero-byte writes stop rather than spin or claim the chunk was saved', () => {
  const { writer } = fixture({ writeSync: () => 0 });
  writer.accept('data'); const s = writer.finish();
  assert.equal(s.state, 'failed'); assert.equal(s.bytes, 0); assert.equal(s.chunks, 0);
});

test('fsync and close failures never certify a complete snapshot', () => {
  for (const method of ['fsyncSync', 'closeSync']) {
    const { writer } = fixture({ [method]() { throw new Error(method); } });
    writer.accept('data'); const s = writer.finish();
    assert.equal(s.state, 'failed'); assert.equal(s.sha256, undefined); assert.match(s.error, new RegExp(method));
  }
});

test('the writer can be injected into an isolated renderer without module scope dependencies', async () => {
  const { runInNewContext } = await import('node:vm');
  const factory = runInNewContext(`(${createHeapFileWriter.toString()})`);
  const { saved, counts } = fixture();
  const fs = { writeSync(fd, b, o, n) { saved.push(b.subarray(o, o + n)); return n; },
    fsyncSync() { counts.sync++; }, closeSync() { counts.close++; } };
  const writer = factory(fs, createHash('sha256'), 8, s => Buffer.from(s));
  writer.accept('isolated'); assert.equal(writer.finish().state, 'complete');
  assert.equal(Buffer.concat(saved).toString(), 'isolated');
});
