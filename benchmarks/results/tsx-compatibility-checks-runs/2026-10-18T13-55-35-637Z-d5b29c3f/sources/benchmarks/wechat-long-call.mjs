import { randomUUID } from 'node:crypto';
import { bounded } from './wechat-appservice.mjs';

// DevTools limits a single evaluate RPC independently of the caller's timer.
// Run the original page method once and retrieve its result with short RPCs.
export async function callLongRunning(mini, method, budgetMs, ...args) {
  return callLongRunningTracked(mini, method, budgetMs, {}, ...args);
}

// Hooks run on the host. Persist the result before releasing its target job;
// a failed persistence hook leaves the original result available for diagnosis.
export async function callLongRunningTracked(mini, method, budgetMs, { onStage, onResult }, ...args) {
  const id = randomUUID(), started = Date.now();
  let completedValue, hasCompletedValue = false;
  const status = { id, method, phase: 'created', submissionState: 'not-requested',
    operationState: 'unknown', releaseState: 'not-requested' };
  const stage = async phase => {
    status.phase = phase;
    if (onStage) await onStage({ ...status, elapsedMs: Date.now() - started });
  };
  const rpc = (promise, label) => bounded(promise, label, Math.max(1, Math.min(20000,
    budgetMs - (Date.now() - started))));
  const recoverTimeout = error => {
    if (!/^(timeout waiting for automator response|(?:Start|Poll) .+ timed out after \d+ ms)$/.test(error.message)) throw error;
    mini.emit?.('benchmark:rpc-recovery', { id, method, elapsedMs: Date.now() - started,
      error: error.message });
  };
  try {
    await stage('submitting');
    status.submissionState = 'requested';
    try { await rpc(mini.evaluate((id, method, args) => {
      const app = getApp(), page = getCurrentPages().slice(-1)[0];
      if (!page || typeof page[method] !== 'function') throw new Error(`Page method missing: ${method}`);
      const jobs = app.__benchmarkLongCalls ??= {};
      jobs[id] = { state: 'running' };
      setTimeout(() => {
        Promise.resolve().then(() => page[method](...args)).then(
          value => { jobs[id] = { state: 'complete', value }; },
          error => { jobs[id] = { state: 'failed', error: error.stack ?? String(error) }; });
      }, 0);
    }, id, method, args), `Start ${method}`);
      status.submissionState = 'acknowledged';
    } catch (error) { recoverTimeout(error); }
    await stage('polling');
    while (Date.now() - started < budgetMs) {
      let job;
      try {
        // The SDK keeps remote handles even for object results read by value.
        // A primitive wire value lets completed witness graphs be collected.
        const encoded = await rpc(mini.evaluate(id => JSON.stringify(getApp().__benchmarkLongCalls?.[id]), id), `Poll ${method}`);
        job = encoded === undefined ? undefined : JSON.parse(encoded);
      } catch (error) {
        // Synchronous AppService work can also block a short poll. Recover only
        // this read; the original page operation must never be submitted twice.
        recoverTimeout(error);
        continue;
      }
      if (!job) throw new Error(`Long-running page job disappeared: ${method}/${id}`);
      status.operationState = job.state;
      if (job.state === 'failed') throw new Error(`AppService ${method}: ${job.error}`);
      if (job.state === 'complete') {
        completedValue = job.value; hasCompletedValue = true;
        await stage('operation-complete');
        if (onResult) {
          await stage('persisting-result');
          await onResult(job.value, { ...status, elapsedMs: Date.now() - started });
        }
        await stage('releasing');
        status.releaseState = 'requested';
        await rpc(mini.evaluate(id => { delete getApp().__benchmarkLongCalls[id]; }, id), `Release ${method}`);
        status.releaseState = 'acknowledged';
        await stage('released');
        return job.value;
      }
      await new Promise(resolve => setTimeout(resolve, Math.min(100, Math.max(1,
        budgetMs - (Date.now() - started)))));
    }
    throw new Error(`AppService ${method} timed out after ${budgetMs} ms; job ${id} retained for diagnosis`);
  } catch (error) {
    const failure = error instanceof Error ? error : new Error(String(error));
    failure.benchmarkLongCall = { ...status, hostResultAvailable: hasCompletedValue, elapsedMs: Date.now() - started };
    // A post-release journal failure must not discard the only remaining copy.
    if (hasCompletedValue) Object.defineProperty(failure, 'benchmarkLongCallResult', { value: completedValue });
    throw failure;
  }
}
