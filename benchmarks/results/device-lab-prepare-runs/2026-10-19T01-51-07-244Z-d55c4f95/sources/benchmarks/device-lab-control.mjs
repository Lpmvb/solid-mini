import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const p = JSON.parse(await readFile('/tmp/solid-mini-device-lab.json'));
const directory = path.join(p.run.results, 'device'); await mkdir(directory, { recursive: true });
const endpoint = 'http://127.0.0.1:18767';
const [op, ...args] = process.argv.slice(2);
const adb = (...args) => execFileSync('/opt/homebrew/bin/adb', ['-s', '6PEA59WOORU4W8KJ', ...args], { timeout: 20000, maxBuffer: 20e6 });
const top = () => adb('shell', 'dumpsys', 'activity', 'activities').toString().split('\n').find(s => s.includes('topResumedActivity='));
if (['capture', 'input', 'memory'].includes(op) && !top()?.includes('com.tencent.mm/.plugin.appbrand.ui.')) throw Error('Miniapp not foreground');
if (op === 'capture') {
  if (!/^[a-z0-9-]+$/.test(args[0])) throw Error('Invalid name');
  const file = path.join(directory, args[0] + '.png');
  await writeFile(file, adb('exec-out', 'screencap', '-p'), { flag: 'wx' }); console.log(file);
} else if (op === 'input') {
  if (!['tap', 'swipe', 'text', 'keyevent'].includes(args[0])) throw Error('Invalid input');
  const file = path.join(directory, `input-${Date.now()}.json`);
  await writeFile(file, JSON.stringify({ at: new Date().toISOString(), args, foreground: top() }));
  adb('shell', 'input', ...args); console.log('input ' + args.join(' '));
} else if (op === 'memory') {
  if (!/^[a-z0-9-]+$/.test(args[0])) throw Error('Invalid name');
  const processes = adb('shell', 'ps', '-A', '-o', 'PID,NAME').toString();
  const activity = adb('shell', 'dumpsys', 'activity', 'activities').toString();
  const samples = [];
  for (const line of processes.split('\n')) {
    const match = /^\s*(\d+)\s+(com\.tencent\.mm(?::appbrand\d+)?)\s*$/.exec(line);
    if (match) samples.push({ pid: Number(match[1]), name: match[2], meminfo: adb('shell', 'dumpsys', 'meminfo', match[1]).toString() });
  }
  const result = { at: new Date().toISOString(), foreground: top(), processes, activity, samples };
  const file = path.join(directory, args[0] + '-memory.json');
  await writeFile(file, JSON.stringify(result, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ file, pids: samples.map(s => ({ pid: s.pid, name: s.name, total: s.meminfo.match(/TOTAL PSS:.*|TOTAL\s+\d+.*/g) })) }));
} else if (op === 'status') console.log(await (await fetch(endpoint + '/status')).text());
else {
  const command = op === 'navigate' ? { op, url: args[0] }
    : op === 'measure' ? { op, action: args[0], n: Number(args[1]) }
    : op === 'workbench' ? { op, action: args[0] } : { op };
  const sent = await fetch(endpoint + '/command', { method: 'POST', body: JSON.stringify(command) });
  if (!sent.ok) throw Error(await sent.text());
  const { seq } = await sent.json();
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    const status = await (await fetch(endpoint + '/status')).json();
    if (status.result?.seq === seq) {
      console.log(JSON.stringify(status.result));
      if (status.result.error) process.exitCode = 1;
      break;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
    if (Date.now() >= deadline) throw Error('Device command timeout: ' + seq);
  }
}
