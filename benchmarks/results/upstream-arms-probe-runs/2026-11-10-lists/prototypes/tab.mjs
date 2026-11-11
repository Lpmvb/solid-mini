// node tab.mjs <json> [cellRegex] : mean / median / min per arm
import { readFileSync } from 'node:fs';
const { samples, arms } = JSON.parse(readFileSync(process.argv[2]));
const re = new RegExp(process.argv[3] ?? '.');
const g = new Map();
for (const s of samples) { const k = s.case + '/' + s.step; if (!re.test(k)) continue;
  if (!g.has(k)) g.set(k, {}); (g.get(k)[s.arm] ??= []).push(s); }
console.log('cell'.padEnd(26) + arms.map(a => a.padStart(16)).join(''));
for (const [k, v] of g) console.log(k.padEnd(26) + arms.map(a => { const t = v[a].map(s => s.totalTime).sort((x, y) => x - y);
  return `${(t.reduce((x, y) => x + y, 0) / t.length).toFixed(1)}/${t[t.length >> 1]}/${t[0]}`.padStart(16); }).join(''));
console.log('bytes'); for (const [k, v] of g) console.log(k.padEnd(26) + arms.map(a => `${v[a][0].calls}c ${v[a][0].bytes}`.padStart(16)).join(''));
