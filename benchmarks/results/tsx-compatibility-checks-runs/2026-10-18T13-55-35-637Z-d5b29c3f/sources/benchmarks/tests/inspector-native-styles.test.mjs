import test from 'node:test';
import assert from 'node:assert/strict';
import { installInspectorNativeStyles } from '../inspector-native-styles.mjs';

test('native style timing preserves identity, receiver, arguments and lazy property values', () => {
  let time = 0; const sentinel = {}, element = {}, extra = {}, argsSeen = [];
  class Style { getPropertyValue(...args) { assert.equal(this, style); argsSeen.push(args); time += 3; return sentinel; } }
  const style = new Style(), target = { CSSStyleDeclaration: Style, getComputedStyle(...args) { assert.equal(this, target); argsSeen.push(args); time += 2; return style; } };
  const a = Object.getOwnPropertyDescriptor(target, 'getComputedStyle'), b = Object.getOwnPropertyDescriptor(Style.prototype, 'getPropertyValue');
  const probe = installInspectorNativeStyles(target, () => time);
  assert.equal(target.getComputedStyle(element, '::before', extra), style); assert.equal(style.getPropertyValue('content', extra), sentinel);
  assert.deepEqual(argsSeen, [[element, '::before', extra], ['content', extra]]);
  const state = probe.state(); assert.equal(state.styleMs, 2); assert.equal(state.propertyMs, 3);
  assert.deepEqual(state.pseudos, { '::before': { calls: 1, ms: 2 } }); assert.deepEqual(state.properties, { content: { calls: 1, ms: 3 } });
  probe.restore(); assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'getComputedStyle'), a);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Style.prototype, 'getPropertyValue'), b);
});
test('unrelated reads pass through; lost ownership and failures refuse restoration', () => {
  const failure = Error('native failure'); class Style { getPropertyValue() { return 'original'; } }
  const style = new Style(), target = { CSSStyleDeclaration: Style, getComputedStyle() { return style; } }, probe = installInspectorNativeStyles(target);
  assert.equal(target.getComputedStyle({}, null), style); assert.equal(style.getPropertyValue('unknown'), 'original');
  assert.equal(probe.state().otherStyleCalls, 1); assert.equal(probe.state().otherPropertyCalls, 1);
  const wrapper = target.getComputedStyle; target.getComputedStyle = () => style; assert.throws(() => probe.restore(), /owned/); target.getComputedStyle = wrapper; probe.restore();
  const bad = { CSSStyleDeclaration: Style, getComputedStyle() { throw failure; } }, broken = installInspectorNativeStyles(bad);
  assert.throws(() => bad.getComputedStyle({}, '::before'), error => error === failure); assert.equal(broken.state().errors, 1); assert.throws(() => broken.restore(), /successful/);
});
test('unsupported descriptors fail before claiming either method', () => {
  class Style { getPropertyValue() {} } const target = { CSSStyleDeclaration: Style };
  Object.defineProperty(target, 'getComputedStyle', { configurable: false, value() {} });
  const original = Style.prototype.getPropertyValue; assert.throws(() => installInspectorNativeStyles(target), /Unsupported/); assert.equal(Style.prototype.getPropertyValue, original);
});
