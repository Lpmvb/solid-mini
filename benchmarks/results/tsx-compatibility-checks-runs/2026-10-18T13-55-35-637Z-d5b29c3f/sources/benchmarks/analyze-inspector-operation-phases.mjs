import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { summarizeCpuWindows } from './cpu-profile-windows.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root=process.cwd(), sources=process.argv.slice(2).map(f=>path.relative(root,path.resolve(f)));
assert.equal(sources.length,5,'Pass probe, business audit, queue analysis, CPU analysis and delivery analysis');
const [source,businessSource,queueSource,cpuSource,deliverySource]=sources;
const run=runPaths(root,'inspector-operation-phases'); await reserveRun(run);
const result={state:'running',source,businessSource,queueSource,cpuSource,deliverySource,steps:[],
  limits:'Existing instrumented run; original measured-prefix frames and callbacks only. App and view profile clocks are each bounded by their own command brackets. The view interval after app send uses the latest compatible converted send time from the independent constant-offset/equal-rate causal bound, not its midpoint. Named windows can overlap and must not be added. CPU weights are statistical, boundary weights uncertain. The completion marker includes observation overhead and is not the native callback instant. Idle/program/GC labels remain unassigned; no pure-IPC, stable gain or deployed-fix claim.'};
const json=async f=>JSON.parse(await readFile(f));
try {
  const scripts=['benchmarks/analyze-inspector-operation-phases.mjs','benchmarks/cpu-profile-windows.mjs',
    'benchmarks/cpu-profile-summary.mjs','benchmarks/shared/evidence.mjs'];
  result.inputs=await hashFiles(root,[...sources,...scripts]);
  for(const f of scripts)await cp(f,path.join(run.results,path.basename(f)),{errorOnExist:true});
  const [p,business,queue,cpu,delivery]=await Promise.all(sources.map(json)), dir=path.dirname(source);
  assert.equal(p.state,'complete'); assert.equal(p.restored.restored,true); assert.deepEqual(p.exceptions,[]);
  assert.deepEqual(p.pidsBefore,p.pidsAfter); assert.equal(p.checks.length,42);
  for(const [file,r] of [[businessSource,business],[queueSource,queue],[cpuSource,cpu],[deliverySource,delivery]]) {
    assert.equal(r.state,'complete'); assert.equal(r.source,source);
    await verifyHashes(root,r.inputs); await verifyHashes(path.dirname(file),r.artifacts);
  }
  assert.equal(business.replay.length,42); assert.equal(queue.steps.length,42); assert.equal(cpu.profiles.length,6);
  assert.equal(delivery.steps.length,42); assert.equal(delivery.queueSource,queueSource);
  for(const r of [queue,cpu,delivery])assert.equal(r.businessSource,businessSource);
  await verifyHashes(path.join(dir,'sources'),p.inputs); await verifyHashes(dir,p.artifacts);
  await verifyHashes(dir,p.jobArtifacts); await verifyHashes(dir,p.profileArtifacts);
  const offset=delivery.offset;
  assert([offset.min,offset.max].every(Number.isFinite)&&offset.min<=offset.max);
  result.deliveryOffset=offset;
  for(const id of ['install','show']) {
    const check=p.checks.find(c=>c.n===5000&&c.id===id), raw=await json(path.join(dir,check.file));
    const q=raw.queueTiming, events=q.events.filter(e=>e.order<=q.measured.order);
    const pushes=events.filter(e=>e.type==='push'), sends=events.filter(e=>e.type==='_sendMessage');
    const acks=events.filter(e=>e.type==='_recvMessage'&&e.frame.opcode===9);
    const arrivals=raw.backendRenders.events.filter(e=>e.id<=raw.backendRenders.measured.state.calls);
    const v=raw.pseudoReplies, ackInputs=v.events.filter(e=>e.type==='input'&&e.sequence<=v.measured.sequence&&e.frames?.some(f=>f[0]===9));
    assert.equal(sends.length,1); assert.equal(arrivals.length,acks.length); assert.equal(arrivals.length,5002);
    assert.equal(ackInputs.length,acks.length);
    const first=arrivals[0].at,last=arrivals.at(-1).at;
    const latestSendInView=sends[0].at-offset.min;
    const intervals={app:[
      {label:'first-push-to-send-return',start:pushes[0].at,end:sends[0].end},
      {label:'send-return-to-first-ack',start:sends[0].end,end:acks[0].at},
      {label:'first-to-last-ack',start:acks[0].at,end:acks.at(-1).end},
      {label:'last-ack-to-observed-completion',start:acks.at(-1).end,end:q.measured.at}],
    view:[
      {label:'after-latest-converted-send-to-first-render-arrival',start:latestSendInView,end:first},
      {label:'first-to-last-render-arrival',start:first,end:last},
      {label:'last-render-arrival-to-first-ack-produced',start:last,end:ackInputs[0].at},
      {label:'first-to-last-ack-produced',start:ackInputs[0].at,end:ackInputs.at(-1).at}]};
    const profile=p.profiles.find(r=>r.check.n===5000&&r.check.id===id), phases=[];
    for(const key of ['app','view']) {
      const target=profile.targets.find(t=>t.key===key); assert(target.clock);
      const rawProfile=await json(path.join(dir,target.file));
      for(const w of intervals[key]) {
        assert(w.end>=w.start,w.label);
        phases.push({target:key,...w,wallMs:w.end-w.start,sampling:summarizeCpuWindows(rawProfile,target.clock,[w])});
      }
    }
    result.steps.push({n:5000,id,callbackMs:raw.trace.callbackMs,
      sendToFirstArrivalBoundsMs:{min:first-sends[0].at+offset.min,max:first-sends[0].at+offset.max},phases});
  }
  result.buildId=p.project.buildId; result.pids=p.pidsAfter;
  await verifyHashes(root,result.inputs); result.artifacts=await hashFiles(run.results,scripts.map(f=>path.basename(f)));
  result.state='complete'; completeRun(run);
}catch(error){result.state='failed';result.error=error.stack;failRun(run,error);process.exitCode=1;}
finally{
  await writeFile(path.join(run.results,'analysis.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({directory:run.results,state:result.state,steps:result.steps.length,error:result.error}));
}
