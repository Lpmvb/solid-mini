import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { notifyObservers } from '../tests/native-observers.mjs';

const output = fileURLToPath(new URL('../examples/counter/miniprogram/', import.meta.url));
let page; let component; let app;
// No DOM, process, Node require, or native queueMicrotask in the guest context.
const context = vm.createContext({
  console,
  App: definition => { app = definition; },
  Page: definition => { page = definition; },
  Component: definition => { component = definition; },
});
const cache = new Map();
function load(filename) {
  filename = path.resolve(filename);
  if (cache.has(filename)) return cache.get(filename).exports;
  const module = { exports: {} }; cache.set(filename, module);
  const execute = vm.runInContext(`(function(require, module, exports) {\n${readFileSync(filename, 'utf8')}\n})`, context, { filename });
  execute(specifier => {
    assert.ok(specifier.startsWith('.'), `Unexpected external import: ${specifier}`);
    return load(path.resolve(path.dirname(filename), specifier));
  }, module, module.exports);
  return module.exports;
}
load(path.join(output, 'app.js'));
load(path.join(output, 'pages/index/index.js'));
load(path.join(output, 'components/stepper/index.js'));
assert.ok(app && page && component);
const runtime = load(path.join(output, 'vendor/solid-mini.js'));
function instance(properties) {
  return { data: {}, properties, setData(patch, done) {
    for (const [key, value] of Object.entries(patch)) {
      const entry = /^(\w+)\[(\d+)\]$/.exec(key);
      if (entry) (this.data[entry[1]] ??= [])[Number(entry[2])] = value;
      else {
        const path = /^(\w+)\[(\d+)\]\.(\w+)$/.exec(key);
        if (path) this.data[path[1]][Number(path[2])][path[3]] = value;
        else this.data[key] = value;
      }
    }
    done?.();
  } };
}
const p = instance();
page.onLoad.call(p, { start: '2' }); page.onShow.call(p);
// Test automatic scheduling through the Promise-based queueMicrotask fallback.
await new Promise(resolve => setImmediate(resolve));
assert.equal(p.data.count, 2); assert.equal(p.data.double, 4); assert.equal(p.data.visits, 1);
p.increment(); runtime.flush(); assert.equal(p.data.count, 3);
p.addTodo(); runtime.flush(); assert.equal(p.data.items.length, 2);
p.toggleTodo({ currentTarget: { dataset: { id: 1 } } }); runtime.flush();
assert.equal(p.data.items[0].done, true);
const c = instance({ step: 1 });
component.lifetimes.attached.call(c); runtime.flush();
c.increment(); runtime.flush(); assert.equal(c.data.value, 1);
c.properties.step = 2; notifyObservers(component, c, ['step']); runtime.flush();
c.increment(); runtime.flush(); assert.equal(c.data.value, 3);
assert.equal(c.data.hint, '每次增加 2');
component.lifetimes.detached.call(c); page.onUnload.call(p);
console.log('Built CommonJS example passed in a VM without DOM or queueMicrotask.');
