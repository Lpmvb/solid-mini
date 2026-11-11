import http from 'node:http';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
const preparation = JSON.parse(await readFile('/tmp/solid-mini-device-lab.json'));
const dir = path.join(preparation.run.results, 'device'); await mkdir(dir, { recursive: true });
let seq = 0, pending, lastPoll;
const results = new Map();
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let data;
    if (req.method === 'POST') { let body = ''; for await (const part of req) body += part; data = JSON.parse(body); }
    let reply;
    if (url.pathname === '/poll') {
      if (url.searchParams.get('build') !== preparation.project.buildId) throw Error('Build identity mismatch');
      if (url.searchParams.get('platform') !== 'android') throw Error('Only Android device results are accepted');
      lastPoll = { at: new Date().toISOString(), build: url.searchParams.get('build'), platform: 'android', model: url.searchParams.get('model') };
      reply = pending && Number(url.searchParams.get('last')) < pending.seq ? pending : null;
    } else if (url.pathname === '/command') {
      if (pending && !results.has(pending.seq)) throw Error('Command still pending');
      pending = { ...data, seq: ++seq }; reply = pending;
      await writeFile(path.join(dir, `command-${seq}.json`), JSON.stringify(pending, null, 2), { flag: 'wx' });
    } else if (url.pathname === '/result') {
      if (data.build !== preparation.project.buildId || data.device?.platform !== 'android' || data.seq !== pending?.seq || results.has(data.seq)) throw Error('Unexpected result');
      await writeFile(path.join(dir, `result-${data.seq}.json`), JSON.stringify(data, null, 2), { flag: 'wx' });
      results.set(data.seq, data); reply = { saved: true };
    } else if (url.pathname === '/status') reply = { lastPoll, pending, result: results.get(pending?.seq), count: results.size };
    else throw Error('Unknown route');
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(reply));
  } catch (error) { res.writeHead(400); res.end(String(error)); }
}).listen(18767, '127.0.0.1', () => console.log('device-lab listening on 18767; ' + preparation.project.buildId));
