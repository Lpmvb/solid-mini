import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { callLongRunning, callLongRunningTracked } from '../wechat-long-call.mjs';

function fixture(page) {
  const app = {}, context = vm.createContext({ getApp: () => app,
    getCurrentPages: () => [page], setTimeout, Promise });
  const mini = { evaluate: async (fn, ...args) => vm.runInContext(`(${fn})`, context)(...args) };
  return { mini, app };
}

test('an IDE poll timeout recovers the same job without repeating page work', async () => {
  let calls = 0, polls = 0;
  const { mini } = fixture({ measure() { calls++; return { callbackMs: 31000 }; } });
  const evaluate = mini.evaluate;
  mini.evaluate = async (fn, ...args) => {
    if (String(fn).includes('__benchmarkLongCalls?.') && ++polls === 1) {
      await new Promise(resolve => setTimeout(resolve, 10));
      throw new Error('timeout waiting for automator response');
    }
    return evaluate(fn, ...args);
  };
  const recoveries = [];
  mini.emit = (name, event) => recoveries.push({ name, event });
  assert.deepEqual(await callLongRunning(mini, 'measure', 1000), { callbackMs: 31000 });
  assert.equal(calls, 1);
  assert.equal(recoveries.length, 1);
  assert.equal(recoveries[0].name, 'benchmark:rpc-recovery');
});

test('a long page method starts exactly once, preserves its result, and releases the job', async () => {
  let calls = 0;
  const { mini, app } = fixture({ async measure(value) {
    calls++;
    await new Promise(resolve => setTimeout(resolve, 15));
    return { value, patches: ['{"x":7}'], callbackMs: 17 };
  } });
  const trace = await callLongRunning(mini, 'measure', 1000, 7);
  assert.deepEqual(trace, { value: 7, patches: ['{"x":7}'], callbackMs: 17 });
  assert.equal(calls, 1);
  assert.equal(Object.keys(app.__benchmarkLongCalls).length, 0);
});

test('page errors and host timeouts retain their jobs without retrying the operation', async () => {
  let calls = 0;
  const failed = fixture({ measure() { calls++; throw new Error('native failure'); } });
  await assert.rejects(callLongRunning(failed.mini, 'measure', 1000), /native failure/);
  assert.equal(calls, 1);
  assert.equal(Object.values(failed.app.__benchmarkLongCalls)[0].state, 'failed');
  const pending = fixture({ measure() { calls++; return new Promise(() => {}); } });
  await assert.rejects(callLongRunning(pending.mini, 'measure', 25), /timed out.*retained for diagnosis/);
  assert.equal(calls, 2);
  assert.equal(Object.values(pending.app.__benchmarkLongCalls)[0].state, 'running');
});

test('polling does not hand witness objects to the SDK remote-handle registry', async () => {
  const value = { rows: Array.from({ length: 1000 }, (_, id) => ({ id, text: `row-${id}` })),
    nested: [null, false, 0, '中文\n"\\', { patches: ['{"x":7}'] }] };
  let calls = 0;
  const { mini, app } = fixture({ snapshot() { calls++; return value; } });
  const evaluate = mini.evaluate, retained = new Map();
  mini.evaluate = async (fn, ...args) => {
    const reply = await evaluate(fn, ...args);
    if (reply !== null && typeof reply === 'object') retained.set(retained.size, reply);
    return reply;
  };
  for (let i = 0; i < 3; i++) assert.deepEqual(await callLongRunning(mini, 'snapshot', 1000), value);
  assert.equal(calls, 3);
  assert.equal(retained.size, 0);
  assert.equal(Object.keys(app.__benchmarkLongCalls).length, 0);
});

test('undefined method results complete but absent jobs still fail', async () => {
  const complete = fixture({ snapshot() {} });
  assert.equal(await callLongRunning(complete.mini, 'snapshot', 1000), undefined);
  assert.equal(Object.keys(complete.app.__benchmarkLongCalls).length, 0);
  const missing = fixture({ snapshot() {} }), evaluate = missing.mini.evaluate;
  missing.mini.evaluate = async (fn, ...args) => {
    if (String(fn).includes('__benchmarkLongCalls?.')) return undefined;
    return evaluate(fn, ...args);
  };
  await assert.rejects(callLongRunning(missing.mini, 'snapshot', 1000), /job disappeared/);
});

test('an unserializable result is retained for diagnosis and never reruns page work', async () => {
  const value = {}; value.self = value;
  let calls = 0;
  const { mini, app } = fixture({ snapshot() { calls++; return value; } });
  await assert.rejects(callLongRunning(mini, 'snapshot', 1000), /circular/i);
  assert.equal(calls, 1);
  const jobs = Object.values(app.__benchmarkLongCalls);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].state, 'complete');
  assert.equal(jobs[0].value, value);
});

test('tracked calls persist primitive-transport results before releasing their exact job', async () => {
  let calls = 0;
  const { mini, app } = fixture({ measure() { calls++; return { rows: [1, 2, 3] }; } });
  const stages = [];
  const result = await callLongRunningTracked(mini, 'measure', 1000, {
    onStage: event => stages.push(event),
    async onResult(value, event) {
      await new Promise(resolve => setTimeout(resolve, 5));
      assert.deepEqual(value, { rows: [1, 2, 3] });
      assert.equal(app.__benchmarkLongCalls[event.id].state, 'complete');
      assert.equal(event.releaseState, 'not-requested');
    },
  });
  assert.deepEqual(result, { rows: [1, 2, 3] });
  assert.equal(calls, 1);
  assert.equal(new Set(stages.map(s => s.id)).size, 1);
  assert.deepEqual(stages.map(s => s.phase), ['submitting', 'polling', 'operation-complete',
    'persisting-result', 'releasing', 'released']);
  assert.equal(stages.at(-1).releaseState, 'acknowledged');
  assert.equal(Object.keys(app.__benchmarkLongCalls).length, 0);
});

test('a failed result archive retains the completed job and reports its stage', async () => {
  let calls = 0;
  const { mini, app } = fixture({ measure() { calls++; return 7; } });
  await assert.rejects(callLongRunningTracked(mini, 'measure', 1000, {
    onResult() { throw new Error('disk unavailable'); },
  }), error => {
    assert.match(error.message, /disk unavailable/);
    const status = error.benchmarkLongCall;
    assert.equal(status.phase, 'persisting-result');
    assert.equal(status.operationState, 'complete');
    assert.equal(status.releaseState, 'not-requested');
    assert.equal(app.__benchmarkLongCalls[status.id].value, 7);
    return true;
  });
  assert.equal(calls, 1);
});

test('a release acknowledgement failure is distinct from an unfinished operation', async () => {
  let calls = 0, archived;
  const { mini, app } = fixture({ measure() { calls++; return 42; } });
  const evaluate = mini.evaluate;
  mini.evaluate = async (fn, ...args) => {
    const value = await evaluate(fn, ...args);
    if (String(fn).includes('delete getApp().__benchmarkLongCalls')) throw new Error('release reply lost');
    return value;
  };
  await assert.rejects(callLongRunningTracked(mini, 'measure', 1000, {
    onResult(value) { archived = value; },
  }), error => {
    assert.match(error.message, /release reply lost/);
    assert.equal(error.benchmarkLongCall.phase, 'releasing');
    assert.equal(error.benchmarkLongCall.operationState, 'complete');
    assert.equal(error.benchmarkLongCall.releaseState, 'requested');
    return true;
  });
  assert.equal(calls, 1);
  assert.equal(archived, 42);
  assert.equal(Object.keys(app.__benchmarkLongCalls).length, 0);
});

test('a submission reply timeout keeps the same tracked job and a host journal failure prevents submission', async () => {
  let calls = 0;
  const { mini } = fixture({ measure() { calls++; return 9; } });
  const evaluate = mini.evaluate, stages = [];
  mini.evaluate = async (fn, ...args) => {
    const value = await evaluate(fn, ...args);
    if (String(fn).includes("state: 'running'")) throw new Error('timeout waiting for automator response');
    return value;
  };
  assert.equal(await callLongRunningTracked(mini, 'measure', 1000, {
    onStage: event => stages.push(event),
  }), 9);
  assert.equal(calls, 1);
  assert.equal(stages.find(s => s.phase === 'polling').submissionState, 'requested');
  await assert.rejects(callLongRunningTracked(mini, 'measure', 1000, {
    onStage() { throw new Error('journal unavailable'); },
  }), error => {
    assert.equal(error.benchmarkLongCall.phase, 'submitting');
    assert.equal(error.benchmarkLongCall.submissionState, 'not-requested');
    return true;
  });
  assert.equal(calls, 1);
});

test('a journal failure after release keeps the completed result on the host error', async () => {
  let calls = 0;
  const { mini, app } = fixture({ measure() { calls++; return { rows: [7] }; } });
  await assert.rejects(callLongRunningTracked(mini, 'measure', 1000, {
    onStage(event) { if (event.phase === 'released') throw new Error('final journal failed'); },
  }), error => {
    assert.equal(error.benchmarkLongCall.phase, 'released');
    assert.equal(error.benchmarkLongCall.releaseState, 'acknowledged');
    assert.equal(error.benchmarkLongCall.hostResultAvailable, true);
    assert.deepEqual(error.benchmarkLongCallResult, { rows: [7] });
    assert.equal(Object.keys(error).includes('benchmarkLongCallResult'), false);
    return true;
  });
  assert.equal(calls, 1);
  assert.equal(Object.keys(app.__benchmarkLongCalls).length, 0);
});
