import test from 'node:test';
import assert from 'node:assert/strict';
import { definePage, defineComponent, bindList, createSignal, onCleanup, flush } from '../dist/index.js';

// Keep the old source setters and callback alive deliberately: disposal must stop
// subscription work, not merely make the native method unreachable.
for (const kind of ['page', 'component']) {
  test(`${kind}: 30 mount/unmount cycles release row subscriptions and restored methods`, () => {
    let definition;
    const metrics = { reads: 0, cleanups: 0 };
    const sources = [];
    const callbacks = [];
    let calls = 0;
    const setup = () => {
      onCleanup(() => { metrics.cleanups++; });
      const rows = Array.from({ length: 20 }, (_, id) => {
        const [amount, write] = createSignal(id);
        sources.push(write);
        return { id, get amount() { metrics.reads++; return amount(); } };
      });
      return { lists: { items: bindList(() => rows, { key: 'id', fields: ['amount'] }) },
        methods: { advance() { sources[sources.length - 1](100); } } };
    };
    if (kind === 'page') {
      globalThis.Page = value => { definition = value; };
      definePage(setup);
    } else {
      globalThis.Component = value => { definition = value; };
      defineComponent({ setup });
    }
    const mount = kind === 'page' ? definition.onLoad : definition.lifetimes.attached;
    const unload = kind === 'page' ? definition.onUnload : definition.lifetimes.detached;
    const host = { data: {}, setData(_patch, callback) { calls++; callbacks.push(callback); } };
    const savedMethods = [];
    for (let cycle = 0; cycle < 30; cycle++) {
      mount.call(host, {}); flush();
      assert.equal(metrics.reads, (cycle + 1) * 20);
      savedMethods.push(host.advance);
      unload.call(host); unload.call(host);
      assert.equal(host.advance, undefined);
      const readsBefore = metrics.reads;
      for (const set of sources) set(200 + cycle);
      for (const advance of savedMethods) advance();
      for (const callback of callbacks) { callback(); callback(); }
      flush();
      assert.equal(metrics.reads, readsBefore, 'Disposed row subscriptions perform no reads');
      assert.equal(calls, cycle + 1, 'Old callbacks and methods submit no work');
      assert.equal(metrics.cleanups, cycle + 1);
    }
  });
}
