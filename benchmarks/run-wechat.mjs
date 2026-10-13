import automator from 'miniprogram-automator';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const bench = fileURLToPath(new URL('./', import.meta.url));
const output = path.join(bench, 'results');
await mkdir(output, { recursive: true });
const cliPath = '/Applications/wechatwebdevtools.app/Contents/MacOS/cli';
async function bounded(promise, label, ms = 60000) {
  let timer;
  try { return await Promise.race([promise, new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms);
  })]); } finally { clearTimeout(timer); }
}
let mini;
try {
  mini = process.env.WECHAT_CONNECT === '1'
    ? await automator.connect({ wsEndpoint: `ws://127.0.0.1:${Number(process.env.WECHAT_PORT ?? 9421)}` })
    : await automator.launch({ cliPath, projectPath: path.join(bench,process.env.WECHAT_PROJECT ?? 'wechat'),
      trustProject: true, port: Number(process.env.WECHAT_PORT ?? 9421), timeout: 60000 });
  if (!mini) throw new Error('DevTools launch returned no connection');
  const results = [];
  for (const framework of ['native','vue','solid']) {
    console.log(`WeChat simulator: ${framework}`);
    const page = await bounded(mini.reLaunch(`/pages/${framework}/index`), `${framework} reLaunch`);
    if (!page) throw new Error(`${framework} page did not launch`);
    const data = await bounded(page.data(), `${framework} page.data`);
    if (!Array.isArray(data.listData) || !Array.isArray(data.listData2)) throw new Error(`${framework} initial data invalid`);
    console.log(`  ${framework}: initial page data verified`);
    const ready = await bounded(page.callMethod('benchmarkStatus'), `${framework} benchmarkStatus preflight`);
    if (ready.state !== 'idle') throw new Error(`${framework} unexpected initial benchmark status: ${ready.state}`);
    await bounded(page.callMethod('runSuite', { warmups: 1, samples: Number(process.env.WECHAT_SAMPLES ?? 5) }), 'runSuite');
    const start = Date.now();
    let lastProgress;
    while (true) {
      const status = await bounded(page.callMethod('benchmarkStatus'), 'benchmarkStatus');
      if (status.state === 'error') throw new Error(status.message);
      if (status.state === 'complete') { results.push(status.result); break; }
      const progress = `${status.round}/${status.id}`;
      if (status.id && progress !== lastProgress) { console.log(`  ${framework}: round ${status.round}, ${status.id}`); lastProgress = progress; }
      if (Date.now() - start > 15 * 60 * 1000) throw new Error(`Suite timeout: ${framework}`);
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    await writeFile(path.join(output, `wechat-${framework}.json`), JSON.stringify(results.at(-1), null, 2)+'\n');
  }
  await writeFile(path.join(output, 'wechat.json'), JSON.stringify({ generatedAt: new Date().toISOString(),
    layer: 'WeChat DevTools simulator; not physical device', results }, null, 2)+'\n');
  console.log('WeChat simulator results saved.');
} catch (error) {
  await writeFile(path.join(output, 'wechat-attempt.json'), JSON.stringify({ generatedAt: new Date().toISOString(),
    state: 'failed', error: error.stack ?? String(error), cliPath,
    project: process.env.WECHAT_PROJECT ?? 'wechat' }, null, 2)+'\n');
  throw error;
} finally { mini?.disconnect(); }
