import { parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { validateLoadedConfig } from './config.mjs';

const constructors = [String, Number, Boolean, Array, Object];
function encode(value) {
  if (constructors.includes(value)) return ['constructor', value.name];
  if (Array.isArray(value)) return ['array', value.map(encode)];
  if (value && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) {
    return ['object', Object.entries(value).map(([key, item]) => [key, encode(item)])];
  }
  if (value === null || ['undefined', 'string', 'boolean', 'number'].includes(typeof value)) return ['value', value];
  throw new TypeError('Config accepts plain values and native property constructors');
}
const { default: config } = await import(pathToFileURL(workerData).href);
validateLoadedConfig(config);
parentPort.postMessage(encode(config));
