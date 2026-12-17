import { Worker } from 'node:worker_threads';
import path from 'node:path';

const constructors = { String, Number, Boolean, Array, Object };
const unsafeNames = new Set(['__proto__', 'prototype', 'constructor']);
export const PAGE_SWITCH_KEYS = ['listenPageScroll', 'canShareToOthers', 'canShareToTimeline'];

export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Walk every plain object and array in a config value, rejecting prototype-polluting keys.
 * Other values (constructors, ports, paths) are left to their own validators. */
export function assertSafeConfigKeys(value, label, seen = new Set()) {
  if (seen.has(value)) return;
  if (Array.isArray(value)) {
    seen.add(value);
    for (let i = 0; i < value.length; i++) assertSafeConfigKeys(value[i], `${label}[${i}]`, seen);
    seen.delete(value);
    return;
  }
  if (!isPlainObject(value)) return;
  seen.add(value);
  for (const [key, item] of Object.entries(value)) {
    if (unsafeNames.has(key)) throw new TypeError(`Unsafe config key in ${label}: ${key}`);
    assertSafeConfigKeys(item, `${label}.${key}`, seen);
  }
  seen.delete(value);
}

function assertPlainJson(value, label, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError(`${label} must contain only finite JSON numbers`);
    return;
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) throw new TypeError(`${label} cannot contain circular references`);
    seen.add(value);
    for (let i = 0; i < value.length; i++) assertPlainJson(value[i], `${label}[${i}]`, seen);
    seen.delete(value);
    return;
  }
  if (isPlainObject(value)) {
    if (seen.has(value)) throw new TypeError(`${label} cannot contain circular references`);
    seen.add(value);
    for (const [key, item] of Object.entries(value)) {
      if (unsafeNames.has(key)) throw new TypeError(`Unsafe config key in ${label}: ${key}`);
      if (item !== undefined) assertPlainJson(item, `${label}.${key}`, seen);
    }
    seen.delete(value);
    return;
  }
  throw new TypeError(`${label} must contain only plain JSON values`);
}

export function validatePageSwitches(entry, label = 'page') {
  if (!isPlainObject(entry)) return;
  for (const key of PAGE_SWITCH_KEYS) {
    if (entry[key] !== undefined && typeof entry[key] !== 'boolean') {
      throw new TypeError(`${label}.${key} must be a boolean`);
    }
  }
  if (isPlainObject(entry.config)) {
    for (const key of PAGE_SWITCH_KEYS) {
      if (entry.config[key] !== undefined && typeof entry.config[key] !== 'boolean') {
        throw new TypeError(`${label}.config.${key} must be a boolean`);
      }
    }
  }
}

export function extractPageSwitches(entry = {}, config = {}) {
  const flags = {};
  const jsonConfig = isPlainObject(config) ? { ...config } : {};
  for (const key of PAGE_SWITCH_KEYS) {
    const value = entry[key] !== undefined ? entry[key] : jsonConfig[key];
    delete jsonConfig[key];
    if (value === true) flags[key] = true;
  }
  return { flags, jsonConfig };
}

export function validateComponentNativeOptions(entry, label = 'component') {
  if (!isPlainObject(entry)) return;
  if (entry.behaviors !== undefined) {
    if (!Array.isArray(entry.behaviors) || entry.behaviors.some(item => typeof item !== 'string')) {
      throw new TypeError(`${label}.behaviors must be an array of strings`);
    }
  }
  if (entry.externalClasses !== undefined) {
    if (!Array.isArray(entry.externalClasses) || entry.externalClasses.some(item => typeof item !== 'string')) {
      throw new TypeError(`${label}.externalClasses must be an array of strings`);
    }
  }
  if (entry.relations !== undefined) {
    if (!isPlainObject(entry.relations)) {
      throw new TypeError(`${label}.relations must be a plain object`);
    }
    for (const [target, relation] of Object.entries(entry.relations)) {
      if (unsafeNames.has(target)) {
        throw new TypeError(`Unsafe relation key in ${label}.relations: ${target}`);
      }
      if (!isPlainObject(relation)) {
        throw new TypeError(`${label}.relations[${JSON.stringify(target)}] must be a plain object`);
      }
      assertPlainJson(relation, `${label}.relations[${JSON.stringify(target)}]`);
    }
  }
}

export function validateLoadedConfig(config) {
  if (!isPlainObject(config)) return;
  assertSafeConfigKeys(config, 'config');
  validatePageSwitches(config, 'config');
  validateComponentNativeOptions(config, 'config');
  if (isPlainObject(config.pages)) {
    for (const [route, entry] of Object.entries(config.pages)) {
      validatePageSwitches(entry, `pages[${JSON.stringify(route)}]`);
    }
  }
  if (isPlainObject(config.components)) {
    for (const [route, entry] of Object.entries(config.components)) {
      validateComponentNativeOptions(entry, `components[${JSON.stringify(route)}]`);
    }
  }
}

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
    const decoded = decode(value);
    validateLoadedConfig(decoded);
    return { root: path.dirname(filename), ...decoded };
  } finally { await worker.terminate(); }
}
