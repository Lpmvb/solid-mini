import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { installInspectorPC13Route } from '../experimental/inspector-pc13-route.mjs';
import { installInspectorPC13ConsumerProbe } from '../inspector-pc13-consumer-probe.mjs';
import { auditInspectorBoundedCase } from '../shared/inspector-bounded-consumers.mjs';

function fixture(enabled) {
  const context = vm.createContext({ performance });
  vm.runInContext(`
    const calls=[],list=Array.from({length:6},(_,slot)=>new Proxy(function(p,m){calls.push({slot,p,m})},{}));
    const refs=list.slice(),service={_cmdListeners:new Map([['51',list]])};
    const probe=(${installInspectorPC13ConsumerProbe})(service,refs,4,${enabled},${installInspectorPC13Route});
    const send=p=>{for(const f of list.slice())f(p,{from:'app',fromShortName:'app'})};`, context);
  const run = source => vm.runInContext(source, context);
  return { run, value: source => JSON.parse(run(`JSON.stringify(${source})`)) };
}

test('serialized consumer harness restores exact native references after live-shaped fallback', () => {
  const f = fixture(true);
  f.run(`send({command:'PC13',data:{value:1}})`);
  assert.equal(f.value('calls').length, 1);
  const previous = f.value('probe.checkpoint().state');
  f.run(`send({command:'PC13',data:{value:2},extra:true})`);
  const after = f.value('probe.checkpoint().state');
  assert.equal(after.restored, true); assert.equal(after.enabled, false);
  assert.equal(f.value('calls').length, 7); assert(f.run('refs.every((fn,i)=>fn===list[i])'));
  f.run(`send({command:'PC13',data:{value:3}})`);
  assert.equal(f.value('calls').length, 13); assert.deepEqual(f.value('probe.checkpoint().state'), after);
  assert.equal(f.value('probe.restore()').exactReferencesRestored, true);
  assert.deepEqual(f.value('probe.takeEvents()'), []); assert.equal(previous.skipped, 5);
});

test('disabled consumer harness leaves native callbacks untouched and rejects stale references', () => {
  const f = fixture(false);
  f.run(`send({command:'PC13',data:{}})`); assert.equal(f.value('calls').length, 6);
  assert(f.run('refs.every((fn,i)=>fn===list[i])')); assert.equal(f.value('probe.restore()').installed, false);
  assert.throws(() => f.run(`(${installInspectorPC13ConsumerProbe})(service,[],4,true,${installInspectorPC13Route})`), /references changed/);
});

test('consumer cleanup cannot claim restoration after foreign ownership changes', () => {
  const f = fixture(true);
  f.run('list[0]=function foreign(){}');
  assert.throws(() => f.run('probe.restore()'), /not restored/);
  assert.equal(f.run('list[0].name'), 'foreign');
});

test('bounded audit rejects reset counters, reactivation after fallback and fabricated no-event counts', () => {
  const f = fixture(true), before = f.value('probe.checkpoint()');
  f.run(`send({command:'PC13',data:{}})`); const after = f.value('probe.checkpoint()');
  const c = { id: 'dynamic-style', commands: [], groups: 0, skipped: 0 };
  const a = { before, after, events: [] }, leg = { routed: true };
  assert.deepEqual(auditInspectorBoundedCase(leg, c, a, 'PC13', before.state), after.state);
  for (const change of [v => { v.after.state.calls = 0; }, v => { v.after.state.skipped = 0; },
    v => { v.events.push({ skipped: true }); }, v => { v.after.state.failures = 1; }]) {
    const bad = structuredClone(a); change(bad);
    assert.throws(() => auditInspectorBoundedCase(leg, c, bad, 'PC13', before.state));
  }
  f.run(`send({command:'PC13',data:{},extra:true})`);
  const stopped = f.value('probe.checkpoint()'); leg.fallback = stopped;
  assert.deepEqual(auditInspectorBoundedCase(leg, { ...c, id: 'publish-extra-shape' },
    { before: after, after: stopped, events: [] }, 'PC13', after.state), stopped.state);
  const reenabled = structuredClone(stopped); reenabled.state.enabled = true;
  assert.throws(() => auditInspectorBoundedCase(leg, { ...c, id: 'publish-after-fallback' },
    { before: stopped, after: reenabled, events: [] }, 'PC13', stopped.state));
});
