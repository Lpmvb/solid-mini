import { Worker } from 'node:worker_threads';
import path from 'node:path';

const constructors = { String, Number, Boolean, Array, Object };
function decode([kind, value]) {
  if (kind === 'constructor') return constructors[value];
  if (kind === 'array') return value.map(decode);
  if (kind === 'object') return Object.fromEntries(value.map(([key, item]) => [key, decode(item)]));
  return value;
}

/** A fresh module graph also reloads config helpers; business runtime stays untouched. */
export async function loadConfig(filename) {
  filename = path.resolve(filename);
  const worker = new Worker(new URL('./config-worker.mjs', import.meta.url), { workerData: filename });
  try {
    const value = await new Promise((resolve, reject) => {
      worker.once('message', resolve); worker.once('error', reject);
      worker.once('exit', code => reject(new Error(`Config loader exited without a result (${code})`)));
    });
    return { root: path.dirname(filename), ...decode(value) };
  } finally { await worker.terminate(); }
}
