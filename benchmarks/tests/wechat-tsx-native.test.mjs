import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readTsxNativeSnapshot, verifyTsxNativeSnapshot, disposeTsxNativeWitness, waitForTsxNativeSnapshot } from '../shared/wechat-tsx-native.mjs';

const engine = { app: { id: 1 }, view: { id: 2 }, context: { id: 17 },
  logical: { framework: 'glass-easel' }, nativeView: { framework: 'glass-easel' } };
const expected = { buildId: 'build', route: 'pages/home/index', slots: true,
  hosts: [{ id: 'primary', value: 0, local: 1, step: 1 }, { id: 'secondary', value: 100, local: 1, step: 10 }] };

function fixture() {
  const logicalMap = [], viewMap = new Map(), hosts = [];
  for (const [index, wanted] of expected.hosts.entries()) {
    const id = index + 18, backend = { _id: id }, props = { value: wanted.value, settings: { step: wanted.step } };
    const logicalNode = { id: wanted.id, tagName: 'native-counter', _$attached: true,
      getMethodCaller: () => ({ properties: props }), getBackendElement: () => backend };
    backend.__wxElement = logicalNode; logicalMap[id] = backend;
    const viewNode = {}; viewMap.set(id, viewNode);
    const elements = [];
    const element = (logicalId, text, dataset = {}, classes = []) => {
      const order = elements.length;
      const node = { id: 'scoped-prefix--' + logicalId, __wxElement: { id: logicalId, dataset }, textContent: text,
        classList: classes, getBoundingClientRect: () => ({ width: 350, height: 150 }),
        compareDocumentPosition: other => elements.indexOf(other) > order ? 4 : 2 };
      elements.push(node); return node;
    };
    element('', '', {}, ['A--native-card']);
    if (index === 0) element('named-slot', 'heading');
    element('native-value', String(wanted.value), { value: wanted.value });
    element('native-local', 'local ' + wanted.local, { value: wanted.local });
    element('native-increment', 'increment +' + wanted.step);
    if (index === 0) element('default-slot', 'default content');
    hosts.push({ id: wanted.id, __wxElement: viewNode, querySelectorAll: () => elements,
      querySelector: () => { throw Error('Component DOM IDs have a platform scope prefix'); } });
  }
  const page = { route: expected.route, __wxWebviewId__: 4 };
  const appContext = vm.createContext({ __glassEaselAdapter__: {
    getAppServiceEngine: () => ({ getCurrentPages: () => [page], getComponentFramework: () => 'glass-easel' }),
    getEnv: () => ({ pages: new Map([[4, { renderBackend: { _elementIdMap: logicalMap },
      getNodeId: node => node.getBackendElement()._id }]]) }),
  } });
  const viewContext = vm.createContext({ __componentFramework__: 'glass-easel',
    __glassEaselAdapter__: { getEnv: () => ({ getNodeId: node => [...viewMap].find(([, n]) => n === node)?.[0],
      getNodeById: id => viewMap.get(id) }) },
    document: { querySelectorAll: () => hosts }, getComputedStyle: () => ({ backgroundColor: 'rgb(255, 255, 255)' }),
    Node: { DOCUMENT_POSITION_FOLLOWING: 4 } });
  const sdkContext = vm.createContext({ getApp: () => ({ __benchmarkBuild: 'build' }),
    top: { __global__: { __messager__: { async invoke(_receiver, _channel, _service, method, id, command, params) {
      assert.equal(method, 'sendDebuggerCommand'); assert.equal(command, 'Runtime.evaluate');
      assert.equal(params.returnByValue, true);
      if (id === 1) assert.equal(params.contextId, 17);
      return { result: { value: vm.runInContext(params.expression, id === 1 ? appContext : viewContext) } };
    } } } },
  });
  const mini = { async evaluate(fn, ...args) {
    sdkContext.args = args;
    const value = await vm.runInContext(`(${fn.toString()})(...args)`, sdkContext);
    assert(value === undefined || typeof value !== 'object', 'SDK transfer must be primitive'); return value;
  } };
  return { mini, appContext, hosts, logicalMap };
}

test('native witness executes in the adapter context without getApp and resolves scoped DOM IDs', async () => {
  const { mini, appContext } = fixture();
  assert.equal(vm.runInContext('typeof getApp', appContext), 'undefined');
  const first = await readTsxNativeSnapshot(mini, engine, 'owned', expected);
  const second = await readTsxNativeSnapshot(mini, engine, 'owned', expected);
  assert.deepEqual(second, first);
  assert.equal(first.view.hosts[0].valueText, '0');
  assert.equal(first.logical.pages[0].hosts[0].instance, 1);
  assert.deepEqual(await disposeTsxNativeWitness(mini, engine, 'owned', 'build'), { removed: true });
});

test('read barrier records delayed render without repeating a business action', async () => {
  const { mini, hosts } = fixture();
  const value = hosts[0].querySelectorAll('*').find(n => n.__wxElement.id === 'native-value');
  value.textContent = '-1'; value.__wxElement.dataset.value = -1;
  const pending = [];
  const captured = await waitForTsxNativeSnapshot(mini, engine, 'owned', expected, {
    attempts: 2, onPending: async row => pending.push(row),
    wait: async () => { value.textContent = '0'; value.__wxElement.dataset.value = 0; },
  });
  assert.equal(pending.length, 1); assert.equal(pending[0].captured.view.hosts[0].value, -1);
  assert.equal(captured.view.hosts[0].value, 0);
});

test('identity mismatch fails immediately while a stale view is pending', async () => {
  const { mini, hosts, logicalMap } = fixture();
  const value = hosts[0].querySelectorAll('*').find(n => n.__wxElement.id === 'native-value');
  value.textContent = '-1'; value.__wxElement.dataset.value = -1;
  logicalMap[19]._id = 18;
  let waits = 0;
  await assert.rejects(() => waitForTsxNativeSnapshot(mini, engine, 'owned', expected,
    { wait: async () => { waits++; } }));
  assert.equal(waits, 0);
});

for (const [name, mutate] of [
  ['zero logical coverage', c => { c.logical.pages[0].hosts = []; }],
  ['zero native coverage', c => { c.view.hosts = []; }],
  ['duplicate native IDs', c => { c.view.hosts[1].nativeId = c.view.hosts[0].nativeId; }],
  ['wrong reverse mapping', c => { c.logical.pages[0].hosts[0].reverseMatches = false; }],
  ['cross-end mismatch', c => { c.view.hosts[0].nativeId += 99; }],
  ['stale property', c => { c.logical.pages[0].hosts[0].step = 2; }],
  ['wrong rendered text', c => { c.view.hosts[0].valueText = '100'; }],
  ['wrong style', c => { c.view.hosts[0].backgroundColor = 'rgb(0, 0, 0)'; }],
  ['swapped slot positions', c => { c.view.hosts[0].namedBeforeValue = false; }],
]) test(`native witness rejects ${name}`, async () => {
  const captured = await readTsxNativeSnapshot(fixture().mini, engine, 'owned', expected);
  mutate(captured); assert.throws(() => verifyTsxNativeSnapshot(captured, expected));
});
