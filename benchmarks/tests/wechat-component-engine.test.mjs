import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readWeChatComponentEngine } from '../shared/wechat-component-engine.mjs';

function fixture({ exception = false, build = 'sealed-build', route = 'pages/home/index' } = {}) {
  const transfers = [];
  const context = vm.createContext({ JSON, location: { origin: 'http://localhost:1234' },
    getApp: () => ({ __benchmarkBuild: build }), getCurrentPages: () => [{ route }],
    top: { __global__: { __messager__: { async invoke(_receiver, _channel, service, method, ...args) {
      if (service === 'IProxyService') return [
        { id: 1, url: 'http://localhost:1234/appservice/session/mainframe' },
        { id: 2, url: 'file:///project.html?projectpath=%2Fsealed' },
        { id: 3, url: 'http://localhost:1234/__pageframe__/' + route },
      ];
      if (method === 'attachDebugger') return undefined;
      assert.equal(method, 'sendDebuggerCommand');
      const [id, command, params] = args;
      assert.equal(command, 'Runtime.evaluate'); assert.equal(params.returnByValue, true);
      if (exception) return { exceptionDetails: { text: 'CDP failed' } };
      const value = id === 2 ? { disposed: true, contexts: [{ id: 17, auxData: { isDefault: true } }] }
        : id === 3 ? { framework: 'glass-easel', rows: 0 }
          : params.expression.startsWith('typeof') ? true
            : { route, framework: 'glass-easel' };
      return { result: { value } };
    } } } },
  });
  return { transfers, mini: { async evaluate(fn, ...args) {
    context.args = args;
    const value = await vm.runInContext(`(${fn.toString()})(...args)`, context);
    transfers.push(value);
    // The SDK retains object results even when the nested CDP request uses returnByValue.
    assert(value === undefined || typeof value !== 'object', 'Object crossed SDK boundary');
    return value;
  } } };
}

test('actual evaluate callbacks await service results and transfer primitives only', async () => {
  const { mini, transfers } = fixture();
  const result = await readWeChatComponentEngine(mini, '/sealed', 'sealed-build');
  assert.equal(result.logical.framework, 'glass-easel');
  assert.equal(result.context.id, 17); assert.equal(result.contextSubscriptionDisposed, true);
  assert.equal(transfers.length, 9);
  assert(transfers.every(value => value === undefined || typeof value === 'string'));
});

test('CDP exceptions remain failures after JSON transport', async () => {
  await assert.rejects(() => readWeChatComponentEngine(fixture({ exception: true }).mini,
    '/sealed', 'sealed-build'), /CDP failed/);
});

test('foreign build is rejected before debugger service calls', async () => {
  const { mini, transfers } = fixture({ build: 'foreign' });
  await assert.rejects(() => readWeChatComponentEngine(mini, '/sealed', 'sealed-build'));
  assert.equal(transfers.length, 1);
});
