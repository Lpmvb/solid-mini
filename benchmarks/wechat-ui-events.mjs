// Prepare/inspect around an actual simulator mouse click through cua_repl.
// This script never invokes toggleSelect or synthesizes a framework event.
import automator from 'miniprogram-automator';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { initialState, mutate } from './shared/workloads.mjs';
import { bounded, call, navigate } from './wechat-appservice.mjs';
const output = fileURLToPath(new URL('./results/wechat-render/', import.meta.url));
const result = JSON.parse(await readFile(`${output}results.json`));
assert.equal(result.state, 'passed', 'Finish measurement before manual UI checks');
const mini = await automator.connect({wsEndpoint:`ws://127.0.0.1:${Number(process.env.WECHAT_RENDER_PORT??9451)}`});
try {
  const [action, argument, mode] = process.argv.slice(2);
  if (action === 'prepare') {
    const framework = argument;
    assert(result.correctness.some(row => row.framework === framework));
    const expected = initialState(12, 7);
    await navigate(mini, `/pages/${framework}/index`);
    await call(mini, 'renderReset', expected);
    if (mode === 'background') { await call(mini,'renderStep',{type:'tab'}); mutate(expected,{type:'tab'}); }
    await mini.pageScrollTo(0);
    const before = await call(mini, 'renderSnapshot');
    assert.deepEqual(before.model, expected);
    assert.equal(before.cards[0].card.dataset.selected, false);
    await writeFile(`${output}ui-pending.json`, JSON.stringify({framework,mode:mode??'foreground',before},null,2));
    console.log(`Ready for real mouse click: ${framework}/${mode??'foreground'}`);
  } else if (action === 'verify') {
    assert(['true','false'].includes(argument));
    const pending = JSON.parse(await readFile(`${output}ui-pending.json`));
    await bounded(mini.evaluate(() => getApp().__renderTracker.settle()), 'UI callback completion');
    const after = await call(mini, 'renderSnapshot');
    assert.deepEqual(after.model, pending.before.model);
    assert.deepEqual(after.summary, pending.before.summary);
    assert.equal(after.cards.length, pending.before.cards.length);
    for (let i=0;i<after.cards.length;i++) {
      assert.deepEqual(after.cards[i].number, pending.before.cards[i].number);
      assert.deepEqual({...after.cards[i].card.dataset,selected:false}, {...pending.before.cards[i].card.dataset,selected:false});
      assert.equal(after.cards[i].card.dataset.selected, i===0 && argument==='true');
    }
    assert.equal(after.stats.pending,0);
    const file=`${pending.framework}-ui-${pending.mode}-${argument}.png`;
    await bounded(mini.screenshot({path:`${output}${file}`}), 'UI screenshot');
    const events=await readFile(`${output}ui-events.json`,'utf8').then(JSON.parse).catch(error=>{
      if(error.code!=='ENOENT')throw error; return [];
    });
    events.push({framework:pending.framework,mode:pending.mode,input:'Actual simulator mouse click through cua_repl',
      verifiedAt:new Date().toISOString(),selectedBefore:pending.before.cards[0].card.dataset.selected,
      selectedAfter:after.cards[0].card.dataset.selected,modelAndOtherRowsUnchanged:true,callbacksCompleted:true,
      screenshot:file,sha256:createHash('sha256').update(await readFile(`${output}${file}`)).digest('hex')});
    await writeFile(`${output}ui-events.json`,JSON.stringify(events,null,2)+'\n');
    await writeFile(`${output}ui-pending.json`,JSON.stringify({...pending,before:after},null,2));
    console.log(`Real mouse click verified: ${pending.framework}/${pending.mode}, selected=${argument}`);
  } else throw new Error('Usage: prepare <framework> [background] | verify true|false');
} finally { mini.disconnect(); }
