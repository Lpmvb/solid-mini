// Prepare/inspect around an actual simulator mouse click through cua_repl.
// Every command writes a new run; the preceding preparation/verification is
// immutable input. No toggleSelect call or synthesized framework event.
import automator from 'miniprogram-automator';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { initialState, mutate } from './shared/workloads.mjs';
import { bounded, call, navigate } from './wechat-appservice.mjs';
import { completeRun, failRun, hashFiles, openRun, reserveRun, runPaths, verifyHashes } from './shared/evidence.mjs';
import { verifyWeChatBuild } from './shared/wechat-evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = runPaths(root, 'wechat-ui');
await reserveRun(run);
let mini;
try {
  const measurement = await openRun(root, 'wechat-render', process.env.WECHAT_RENDER_RUN);
  assert.equal(measurement.metadata.state, 'complete', 'Finish measurement before UI checks');
  const measurementFile = path.join(measurement.directory, 'results.json');
  const result = JSON.parse(await readFile(measurementFile));
  assert.equal(result.state, 'passed');
  assert(result.projectEvidence, 'Use a run with live project identity, not an archived report');
  const inputFiles = [measurementFile];
  const prior = process.env.WECHAT_UI_RUN
    ? await openRun(root, 'wechat-ui', process.env.WECHAT_UI_RUN) : undefined;
  let previous;
  let events = [];
  if (prior) {
    assert.equal(prior.metadata.state, 'complete');
    const pendingFile = path.join(prior.directory, 'ui-pending.json');
    const eventsFile = path.join(prior.directory, 'ui-events.json');
    inputFiles.push(pendingFile, eventsFile);
    previous = JSON.parse(await readFile(pendingFile));
    assert.equal(previous.measurementRun, measurement.id, 'UI checks must use one measurement');
    events = JSON.parse(await readFile(eventsFile));
    events = events.map(event => ({ ...event, screenshot: path.relative(run.results,
      path.resolve(prior.directory, event.screenshot)) }));
  }
  const inputHashes = await hashFiles(root, inputFiles.map(file => path.relative(root, file)));
  const hashes = await hashFiles(root, ['benchmarks/wechat-ui-events.mjs', 'benchmarks/wechat-appservice.mjs',
    'benchmarks/shared/workloads.mjs', 'benchmarks/shared/evidence.mjs', 'benchmarks/shared/wechat-evidence.mjs']);
  const evidence = result.projectEvidence;
  await verifyHashes(root, evidence.buildInputs);
  await verifyHashes(evidence.project, evidence.projectHashes);
  mini = await bounded(automator.connect({
    wsEndpoint: `ws://127.0.0.1:${Number(process.env.WECHAT_RENDER_PORT ?? 9441)}`,
  }), 'Connect to DevTools');
  await verifyWeChatBuild(mini, evidence.buildId, bounded);
  const [action, argument, mode] = process.argv.slice(2);
  let pending;
  if (action === 'prepare') {
    const framework = argument;
    assert(result.correctness.some(row => row.framework === framework));
    assert(mode === undefined || mode === 'background', 'Mode must be foreground (omitted) or background');
    const expected = initialState(12, 7);
    await navigate(mini, `/pages/${framework}/index`);
    await call(mini, 'renderReset', expected);
    if (mode === 'background') {
      await call(mini, 'renderStep', { type: 'tab' });
      mutate(expected, { type: 'tab' });
    }
    await bounded(mini.pageScrollTo(0), 'Scroll to first coupon');
    const before = await call(mini, 'renderSnapshot');
    assert.deepEqual(before.model, expected);
    assert.equal(before.cards[0].card.dataset.selected, false);
    pending = { framework, mode: mode ?? 'foreground', before };
    console.log(`Ready for real mouse click: ${framework}/${pending.mode}`);
  } else if (action === 'verify') {
    assert(previous, 'Pass WECHAT_UI_RUN from the preceding prepare or verify command');
    assert(['true', 'false'].includes(argument));
    await bounded(mini.evaluate(() => getApp().__renderTracker.settle()), 'UI callback completion');
    const after = await call(mini, 'renderSnapshot');
    assert.deepEqual(after.model, previous.before.model);
    assert.deepEqual(after.summary, previous.before.summary);
    assert.equal(after.cards.length, previous.before.cards.length);
    for (let i = 0; i < after.cards.length; i++) {
      assert.deepEqual(after.cards[i].number, previous.before.cards[i].number);
      assert.deepEqual({ ...after.cards[i].card.dataset, selected: false },
        { ...previous.before.cards[i].card.dataset, selected: false });
      assert.equal(after.cards[i].card.dataset.selected, i === 0 && argument === 'true');
    }
    assert.equal(after.stats.pending, 0);
    const file = 'click.png';
    await bounded(mini.screenshot({ path: path.join(run.results, file) }), 'UI screenshot');
    events.push({ measurementRun: measurement.id, framework: previous.framework, mode: previous.mode,
      input: 'Actual simulator mouse click through cua_repl', verifiedAt: new Date().toISOString(),
      selectedBefore: previous.before.cards[0].card.dataset.selected,
      selectedAfter: after.cards[0].card.dataset.selected, modelAndOtherRowsUnchanged: true,
      callbacksCompleted: true, screenshot: file,
      sha256: createHash('sha256').update(await readFile(path.join(run.results, file))).digest('hex') });
    pending = { ...previous, before: after };
    console.log(`Real mouse click verified: ${previous.framework}/${previous.mode}, selected=${argument}`);
  } else throw new Error('Usage: prepare <framework> [background] | verify true|false');
  await verifyHashes(root, inputHashes);
  await verifyHashes(root, hashes);
  await verifyHashes(root, evidence.buildInputs);
  await verifyHashes(evidence.project, evidence.projectHashes);
  for (const event of events) {
    assert.equal(createHash('sha256').update(await readFile(path.resolve(run.results, event.screenshot))).digest('hex'),
      event.sha256, 'UI screenshot unchanged');
  }
  await writeFile(path.join(run.results, 'ui-events.json'), JSON.stringify(events, null, 2) + '\n', { flag: 'wx' });
  await writeFile(path.join(run.results, 'ui-pending.json'), JSON.stringify({
    ...pending, measurementRun: measurement.id, hashes, inputHashes,
  }, null, 2) + '\n', { flag: 'wx' });
  completeRun(run, { stage: action, measurementRun: measurement.id, verifiedEvents: events.length });
  console.log(`Use WECHAT_UI_RUN=${run.id} for the next command or summary.`);
} catch (error) {
  failRun(run, error);
  throw error;
} finally { mini?.disconnect(); }
