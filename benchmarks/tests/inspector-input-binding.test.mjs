import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { installInspectorInputBinding } from '../experimental/inspector-input-binding.mjs';

function fixture() {
  const timers = [];
  const context = vm.createContext({ setTimeout(fn) { timers.push(fn); return timers.length; } });
  vm.runInContext(`
    globalThis.constructions=0;
    const Recorder=class{constructor(){constructions++;this.isStop=false;this.assertMode=''}
      async recordEvent(){} async formatInput(){}};
    const Replayer=class{constructor(){constructions++}async replayCommand(){}};
    globalThis.recorder=new Recorder();globalThis.replayer=new Replayer();
    globalThis.modules={recorderR:{domFinder:{}},recorderS:{inputTagNames:[]},
      recorderH:{EPageframeCMD:{}},replayerR:{getElement(){}},replayerI:{inputTagNames:[]}};
    globalThis.candidate={originalRecorder:Recorder.toString(),originalReplayer:Replayer.toString(),
      recorder:'class{async recordEvent(gate){if(gate)await gate;return this.formatInput()}async formatInput(){return 7}}',
      replayer:'class{async replayCommand(){setTimeout(()=>{},100);return 9}}'};
    globalThis.install=${installInspectorInputBinding};
    globalThis.originals=[recorder.recordEvent,recorder.formatInput,replayer.replayCommand];
  `, context);
  const run = source => vm.runInContext(source, context);
  return { run, context, timers, install: () => run("install.call(recorder,replayer,modules,candidate,'binding')") };
}

test('actual instance method binding constructs no service and waits for its delayed callback before exact restore', async () => {
  const f = fixture();
  f.run("Object.defineProperty(recorder,'formatInput',{value:recorder.formatInput,configurable:true,writable:false,enumerable:true});globalThis.before=Object.getOwnPropertyDescriptor(recorder,'formatInput')");
  assert(f.install().methodsOwned);
  assert.equal(f.run('constructions'), 2);
  assert.equal(await f.run('recorder.recordEvent()'), 7);
  assert.equal(await f.run('replayer.replayCommand()'), 9);
  assert.equal(f.run('binding.state().timers'), 1);
  assert.throws(() => f.run('binding.restore()'), /still has work/);
  f.timers[0]();
  const restored = f.run('binding.restore()');
  assert(restored.restored && restored.originalMethods && restored.originalDescriptors && restored.prototypesOriginal && restored.keyAbsent);
  assert.equal(restored.counts.delayedCallbacks, 1);
  assert(f.run("Reflect.ownKeys(before).every(k=>before[k]===Object.getOwnPropertyDescriptor(recorder,'formatInput')[k])"));
  assert(f.run('recorder.recordEvent===originals[0]&&recorder.formatInput===originals[1]&&replayer.replayCommand===originals[2]'));
});

test('binding refuses restore while an ignored SDK async call is still in flight', async () => {
  const f = fixture(); f.install();
  f.run('globalThis.pending=new Promise(resolve=>globalThis.release=resolve);globalThis.work=recorder.recordEvent(pending)');
  assert.equal(f.run('binding.state().active'), 1);
  assert.throws(() => f.run('binding.restore()'), /still has work/);
  f.run('release()'); await f.run('work');
  assert.equal(f.run('binding.state().active'), 0);
  assert(f.run('binding.restore().restored'));
});

test('binding refuses lost ownership without overwriting another owner', () => {
  const f = fixture(); f.install();
  f.run("globalThis.owned=Object.getOwnPropertyDescriptor(replayer,'replayCommand');replayer.replayCommand=()=>42");
  assert.throws(() => f.run('binding.restore()'), /ownership changed/);
  assert.equal(f.run('replayer.replayCommand()'), 42);
  assert(f.run("Object.hasOwn(globalThis,'binding')"));
  f.run("Object.defineProperty(replayer,'replayCommand',owned)");
  assert(f.run('binding.restore().restored'));
});

test('binding refuses source or module drift before changing any SDK method', () => {
  for (const change of ["candidate.originalReplayer+=' '", 'modules.recorderR={}']) {
    const f = fixture(); f.run(change);
    assert.throws(f.install, /identity changed|incomplete/);
    assert(f.run("!Object.hasOwn(globalThis,'binding')&&recorder.recordEvent===originals[0]&&replayer.replayCommand===originals[2]"));
  }
});
