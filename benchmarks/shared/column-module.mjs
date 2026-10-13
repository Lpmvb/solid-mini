import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Keep signals and the private TS bridge in one bundle; support Node >=22.12 without
// relying on optional TS stripping in a particular Node release.
export async function columnModule() {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const built = await build({ stdin: { resolveDir: root, contents: `
    export * from './benchmarks/experimental/column-list.mjs';
    export { createBridge } from './src/bridge.ts';
    export { flush, createRoot } from '@solidjs/signals';
  ` }, bundle: true, platform: 'neutral', format: 'cjs', target: 'es2020', write: false,
  conditions: process.execArgv.includes('--conditions=development') ? ['development'] : ['default'] });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', built.outputFiles[0].text)(module, module.exports, createRequire(import.meta.url));
  return module.exports;
}
