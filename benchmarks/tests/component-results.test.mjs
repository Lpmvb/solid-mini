import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSteps, componentStructureSteps } from '../shared/wechat-component.mjs';
import { componentMeasurement, recoverComponentMeasurements, summarizeComponentMeasurements } from '../shared/component-results.mjs';

function capture() {
  const arms = ['native', 'public'].map(component => ({ name: component, shape: 'scalar', props: 'scalar', component }));
  const source = { methodology: { arms, sizes: [100], rounds: 1 }, exceptions: [], measurements: [], correctness: [] };
  const ids = ['install', ...componentSteps(100).map(step => step.id)];
  for (const round of [-1, 0]) for (const arm of arms) {
    for (const id of [...ids, ...(round === -1 ? componentStructureSteps(100).map(step => step.id) : [])]) {
      const structural = !ids.includes(id);
      const check = { round, arm: arm.name, n: 100, id, structural, wxmlRows: 100, componentInstances: 100,
        model: true, view: true, wxml: true, branches: true, callback: true, replay: true, patchKeys: true };
      source.correctness.push(check);
      if (round < 0 || structural) continue;
      source.measurements.push({ round, arm: { shape: arm.shape, props: arm.props, window: false }, n: 100, id,
        wxmlRows: 100, componentInstances: 100, patches: ['{"value":1}'], bytes: 11, calls: 1,
        callbackMs: 2, componentCallbackMs: 3, componentCalls: 100, hostViewBytes: 20, submissions: [] });
    }
  }
  return source;
}

test('runner metadata survives trace and view field collisions', () => {
  const metadata = { round: 0, arm: 'public-component', n: 100, id: 'install' };
  assert.deepEqual(componentMeasurement(metadata, { arm: { shape: 'scalar' }, callbackMs: 7 }, { n: 0 }),
    { ...metadata, callbackMs: 7 });
});

test('complete captures recover labels without changing timings, patches or the failed source', () => {
  const source = capture(), before = JSON.stringify(source);
  const recovered = recoverComponentMeasurements(source);
  assert.equal(JSON.stringify(source), before);
  for (let i = 0; i < recovered.length; i++) {
    assert.equal(recovered[i].callbackMs, source.measurements[i].callbackMs);
    assert.equal(recovered[i].patches, source.measurements[i].patches);
  }
  const summary = summarizeComponentMeasurements(recovered, source.methodology);
  assert.equal(summary.length, 9);
  assert.deepEqual(summary[0].arms.public.componentCallbackMs, { median: 3, min: 3, max: 3 });
});

test('recovery rejects incomplete, reordered, duplicate-arm and failed-check captures', () => {
  for (const mutate of [
    source => source.measurements.pop(),
    source => { [source.measurements[0], source.measurements[1]] = [source.measurements[1], source.measurements[0]]; },
    source => { source.correctness.find(check => check.round === 0 && check.arm === 'public').arm = 'native'; },
    source => { source.correctness[0].replay = false; },
    source => { source.exceptions.push({ message: 'runtime failed' }); },
    source => { source.measurements[0].arm.shape = 'flat'; },
  ]) {
    const source = capture(); mutate(source);
    assert.throws(() => recoverComponentMeasurements(source));
  }
});
