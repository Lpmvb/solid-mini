#!/usr/bin/env node
import path from 'node:path';
import { buildApp, watchApp } from './app.mjs';
import { loadConfig } from './config.mjs';

const [command, filename = 'solid-mini.config.mjs'] = process.argv.slice(2);
if (!['build', 'watch'].includes(command)) throw new Error('Usage: solid-mini build|watch [config.mjs]');
const configFile = path.resolve(filename);
const load = () => loadConfig(configFile);
const report = result => console.log(`Built ${Object.keys(result.entries).length} entries -> ${result.outdir}`);
if (command === 'build') report(await buildApp(await load()));
else {
  const watcher = await watchApp(load, { onBuild: report, onError: error => console.error(error.message) });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await watcher.close(); process.exit(0); });
}
