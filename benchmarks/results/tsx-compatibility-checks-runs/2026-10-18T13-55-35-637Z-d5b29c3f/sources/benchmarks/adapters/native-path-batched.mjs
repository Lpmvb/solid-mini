// Stronger native comparison: known path + batching + one in-flight request.
import { mutate } from '../shared/workloads.mjs';
function createBridge(host) {
  let active = true; let scheduled = false; let busy; let dirty = false; let ack;
  function drain(host) {
    if (!active || scheduled || busy || !dirty) return;
    dirty = false;
    const value = host.data.listData[0]?.amount;
    if (value === ack) return;
    const request = busy = {}; let completed = false;
    try {
      host.setData({ 'listData[0].amount': value }, () => {
        if (!active || completed) return;
        completed = true; ack = value;
        if (busy === request) busy = undefined;
        drain(host);
      });
    } catch (error) {
      if (!completed) { completed = true; if (busy === request) busy = undefined; dirty = true; }
      throw error;
    }
  }
  return {
    resetBenchmark(value) { host.setData(value, () => { if (active) ack = value.listData[0]?.amount; }); },
    applyBenchmark(operation) {
      if (operation.type !== 'one') throw new Error('Native batched path supports only one-item edits');
      if (!active) return;
      mutate(host.data, operation); dirty = true;
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => { scheduled = false; drain(host); });
    },
    onUnload() { active = false; dirty = false; },
  };
}
export function registerPage() {
  const bridges = new WeakMap();
  Page({ data: { listData: [], listData2: [], show2: false },
    onLoad() { bridges.set(this, createBridge(this)); },
    resetBenchmark(value) { bridges.get(this).resetBenchmark(value); },
    applyBenchmark(operation) { bridges.get(this).applyBenchmark(operation); },
    onUnload() { bridges.get(this)?.onUnload(); bridges.delete(this); },
  });
}
