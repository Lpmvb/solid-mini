import assert from 'node:assert/strict';
import { componentSteps, componentStructureSteps, checkComponentControls } from './wechat-component.mjs';

export function componentMeasurement(metadata, trace, view) {
  // Trace carries the page's axis in `arm`; the runner owns the sample label.
  return { ...trace, ...view, ...metadata };
}

export function recoverComponentMeasurements(source) {
  const { arms, sizes, rounds } = source.methodology;
  const ids = ['install', ...componentSteps(100).map(step => step.id)];
  assert.equal(source.exceptions.length, 0, 'No runtime exception may be recovered as success');
  assert.equal(source.measurements.length, rounds * sizes.length * arms.length * ids.length);
  assert.equal(source.correctness.length, (rounds + 1) * sizes.length * arms.length * ids.length
    + arms.length * componentStructureSteps(100).length);
  for (const check of source.correctness) for (const key of ['model', 'view', 'wxml', 'branches', 'callback', 'replay', 'patchKeys']) {
    assert.equal(check[key], true, `Missing ${key} validation`);
  }
  const checks = source.correctness.filter(check => check.round >= 0 && !check.structural);
  assert.equal(checks.length, source.measurements.length);
  const measurements = source.measurements.map((trace, index) => {
    const check = checks[index];
    for (const key of ['round', 'n', 'id', 'wxmlRows', 'componentInstances']) {
      assert.deepEqual(trace[key], check[key], `Recovery order mismatch: ${key}/${index}`);
    }
    const arm = arms.find(arm => arm.name === check.arm);
    assert(arm, 'Recovery must name a recorded arm');
    assert.deepEqual(trace.arm, { shape: arm.shape, props: arm.props, window: !!arm.window }, 'Recorded page axis');
    return componentMeasurement({ round: check.round, arm: check.arm, n: check.n, id: check.id }, trace, {});
  });
  for (const n of sizes) for (let round = 0; round < rounds; round++) for (const id of ids) {
    const members = measurements.filter(m => m.round === round && m.n === n && m.id === id);
    assert.deepEqual(members.map(m => m.arm).sort(), arms.map(arm => arm.name).sort(), 'Every cell has each arm once');
    checkComponentControls(members.map(sample => ({ arm: arms.find(arm => arm.name === sample.arm), patch: sample.patches[0] })));
  }
  return measurements;
}

export function summarizeComponentMeasurements(measurements, { sizes, rounds, arms: componentArms }) {
  const ids = ['install', ...componentSteps(100).map(step => step.id)];
  const time = values => {
    const kept = values.filter(value => Number.isFinite(value));
    if (!kept.length) return null;
    const sorted = [...kept].sort((a, b) => a - b);
    return { median: sorted[Math.floor(sorted.length / 2)], min: sorted[0], max: sorted[sorted.length - 1] };
  };
  return sizes.flatMap(n => ids.map(id => ({ n, id,
    arms: Object.fromEntries(componentArms.map(arm => {
      const samples = measurements.filter(m => m.arm === arm.name && m.n === n && m.id === id);
      assert.equal(samples.length, rounds);
      for (const key of ['bytes', 'calls', 'wxmlRows', 'componentInstances']) {
        assert.equal(new Set(samples.map(m => m[key])).size, 1, `${key} stable across samples`);
      }
      assert.equal(new Set(samples.map(m => m.submissions.length)).size, 1, 'submissions stable across samples');
      const submissions = samples[0].submissions;
      return [arm.name, { samples: rounds, callbackMs: time(samples.map(m => m.callbackMs)),
        componentCallbackMs: time(samples.map(m => m.componentCallbackMs)),
        bytes: samples[0].bytes, calls: samples[0].calls, wxmlRows: samples[0].wxmlRows,
        componentCalls: time(samples.map(m => m.componentCalls)),
        componentInstances: samples[0].componentInstances,
        submissions: submissions.length,
        submitDelayMs: time(samples.flatMap(m => m.submissions.map(s => s.submitDelayMs))),
        returnMs: time(samples.flatMap(m => m.submissions.map(s => s.returnMs))),
        nativeMs: time(samples.flatMap(m => m.submissions.map(s => s.nativeMs))),
        hostViewBytes: time(samples.map(m => m.hostViewBytes)) }];
    })) })));
}
