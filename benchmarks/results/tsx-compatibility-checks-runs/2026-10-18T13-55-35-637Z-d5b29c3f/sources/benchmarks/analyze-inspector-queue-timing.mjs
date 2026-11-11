import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { joinInspectorRenderFrames } from './inspector-queue-replay.mjs';
import { runPaths, reserveRun, hashFiles, verifyHashes, completeRun, failRun } from './shared/evidence.mjs';

const root = process.cwd(), sources = process.argv.slice(2).map(file => path.relative(root, path.resolve(file)));
assert(sources.length === 4 || sources.length === 5, 'Pass probe, business audit, reply audit, queue-route capture and optional backend capture');
const [source, businessSource, replySource, routeSource, backendSource] = sources, run = runPaths(root, 'inspector-queue-analysis'); await reserveRun(run);
const result = { state: 'running', source, businessSource, replySource, routeSource, backendSource, steps: [],
  limits: 'Independent queue push/send FIFO and callback-ID replay, with original render invocation and view trigger boundaries. App/view clocks are separate; no cross-clock subtraction or exclusive CPU claims. Instrumented sequential diagnostic, not stable performance or a fix.' };
const json = async file => JSON.parse(await readFile(file));
const distribution = values => {
  values.sort((a, b) => a - b); const at = q => values.length ? values[Math.ceil(values.length * q) - 1] : null;
  return { count: values.length, min: values[0] ?? null, p50: at(.5), p95: at(.95), max: values.at(-1) ?? null };
};

try {
  result.inputs = await hashFiles(root, [...sources, 'benchmarks/analyze-inspector-queue-timing.mjs', 'benchmarks/inspector-queue-replay.mjs', 'benchmarks/shared/evidence.mjs']);
  await cp('benchmarks/analyze-inspector-queue-timing.mjs', path.join(run.results, 'analyzer.mjs'), { errorOnExist: true });
  await cp('benchmarks/inspector-queue-replay.mjs', path.join(run.results, 'replay.mjs'), { errorOnExist: true });
  const p = await json(source), business = await json(businessSource), replies = await json(replySource), route = await json(routeSource), directory = path.dirname(source);
  assert.equal(p.state, 'complete'); assert.equal(p.profileMessageQueue, true); assert.equal(p.profileRenderRequests, true);
  assert.equal(p.restored.restored, true); assert.deepEqual(p.exceptions, []); assert.deepEqual(p.pidsBefore, p.pidsAfter);
  assert.equal(business.state, 'complete'); assert.equal(business.source, source); assert.equal(business.replay.length, 42);
  assert.equal(replies.state, 'complete'); assert.equal(replies.source, source); assert.equal(replies.businessSource, businessSource);
  for (const [file, record] of [[businessSource, business], [replySource, replies], [routeSource, route]]) {
    assert.equal(record.state, 'complete'); await verifyHashes(root, record.inputs); await verifyHashes(path.dirname(file), record.artifacts);
  }
  assert.equal((await json(route.source)).project.buildId, p.project.buildId); assert.deepEqual(route.pidsAfter, p.pidsBefore);
  assert.equal(route.capture.page._sendMessage.source, 'e=>r.sendSync(e,[this.id])');
  for (const key of ['app', 'view', 'ui']) assert.equal(route.engine[key].id, p.engine[key].id);
  await verifyHashes(path.join(directory, 'sources'), p.inputs); await verifyHashes(directory, p.artifacts); await verifyHashes(directory, p.jobArtifacts);
  assert.equal(!!p.profileViewBackend,!!backendSource);
  if(backendSource){
    const backend=await json(backendSource);assert.equal(backend.state,'complete');
    await verifyHashes(root,backend.inputs);await verifyHashes(path.dirname(backendSource),backend.artifacts);
    assert.equal((await json(backend.source)).project.buildId,p.project.buildId);assert.deepEqual(backend.pidsAfter,p.pidsBefore);
    assert.equal(p.pseudoReplyInstalled.backendSource,backend.capture.backendRender.source);
  }
  let backendLast={calls:0,errors:0,owned:true};
  let last = p.queueTimingInstalled, order = 0, viewLast = { calls: 0, errors: 0, owned: true };
  const totals = { frames: 0, sends: 0, renders: 0, callbacks: 0, viewTriggers: 0 };
  for (const check of p.checks) {
    const raw = await json(path.join(directory, check.file)), q = raw.queueTiming, v = raw.viewRenders, r = raw.renderRequests;
    assert.deepEqual(q.before.state, last); assert.equal(q.before.order, order); assert.deepEqual(v.before.state, viewLast);
    const counts = { ...last }, measured = { ...last }, pending = [], pushed = [], sent = [], received = [], marks = [], stack = [];
    assert(q.before.at <= q.measured.at && q.measured.at <= q.after.at);
    for (const e of q.events) {
      assert(Object.hasOwn(counts, e.type)); assert.equal(e.threw, undefined);
      assert([e.at,e.end].every(Number.isFinite)); assert(q.before.at <= e.at && e.at <= e.end && e.end <= q.after.at);
      assert(e.order > q.before.order && e.endOrder <= q.after.order && e.order < e.endOrder);
      counts[e.type]++; if(e.order <= q.measured.order) { measured[e.type]++; assert(e.end <= q.measured.at); }
      marks.push({ order:e.order,at:e.at,start:true,event:e }, { order:e.endOrder,at:e.end,start:false,event:e });
      if(e.type === 'push') { assert(Number.isSafeInteger(e.frame.opcode)); pending.push(e); pushed.push(e); }
      if(e.type === '_sendMessage') {
        assert.equal(e.argumentCount,1); assert(Array.isArray(e.frames) && e.frames.length);
        const prefix=pending.splice(0,e.frames.length); assert.deepEqual(e.frames,prefix.map(x=>x.frame));
        assert(prefix.every(x=>x.at <= e.at));
        sent.push({ event:e,pushes:prefix });
      }
      if(e.type === '_recvMessage') received.push(e);
    }
    let time=q.before.at;
    for(const mark of marks.sort((a,b)=>a.order-b.order)) {
      assert.equal(mark.order,++order); assert(mark.at>=time); time=mark.at;
      if(mark.start)stack.push(mark.event);else assert.equal(stack.pop(),mark.event);
    }
    assert.equal(stack.length,0); assert.equal(pending.length,0); assert.equal(order,q.after.order);
    assert.deepEqual(counts,q.after.state); assert.deepEqual(measured,q.measured.state); last=counts;
    const requestPushes=pushed.filter(e=>e.frame.opcode===8), requestReceives=received.filter(e=>e.frame.opcode===9);
    assert.equal(requestPushes.length,r.events.length); assert.equal(requestReceives.length,r.events.length);
    const viewReplyFrames=raw.pseudoReplies.events.filter(e=>e.type==='input' && e.frames).flatMap(e=>e.frames)
      .filter(f=>f[0]===9 || f[0]===79).map(f=>({opcode:f[0],id:f[1]}));
    assert.deepEqual(received.filter(e=>[9,79].includes(e.frame.opcode)).map(e=>e.frame),viewReplyFrames);
    const sentRequests=joinInspectorRenderFrames(q.events,r.events);
    assert.equal(sentRequests.length,requestPushes.length);
    const viewCounts={...viewLast}; assert(v.before.at<=v.measured.at && v.measured.at<=v.after.at);
    let viewTime=v.before.at,viewMeasured=viewLast.calls;
    for(const e of v.events) {
      assert.equal(e.id,++viewCounts.calls);assert.equal(e.threw,undefined);assert.equal(e.argumentCount,0);
      assert(viewTime<=e.at && e.at<=e.end && e.end<=v.after.at);viewTime=e.end;
      if(e.id<=v.measured.state.calls){assert(e.end<=v.measured.at);viewMeasured++;}
    }
    assert.deepEqual(viewCounts,v.after.state);assert.equal(viewMeasured,v.measured.state.calls);viewLast=viewCounts;
    const operation=sentRequests.filter(e=>e.push.order<=q.measured.order), operationSends=sent.filter(e=>e.event.order<=q.measured.order);
    const ackInputs=raw.pseudoReplies.events.filter(e=>e.type==='input' && e.sequence<=raw.pseudoReplies.measured.sequence && e.frames?.some(f=>f[0]===9));
    const triggers=v.events.filter(e=>e.id<=v.measured.state.calls);
    const maxSendEnd=operation.length?Math.max(...operation.map(e=>e.send.end)):null;
    const minReceive=operation.length?Math.min(...operation.map(e=>e.receive.at)):null;
    let backendTiming=null;
    if(backendSource){
      const b=raw.backendRenders;assert.deepEqual(b.before.state,backendLast);
      assert(b.before.at<=b.measured.at && b.measured.at<=b.after.at);
      const current={...backendLast};let t=b.before.at,measured=backendLast.calls;
      for(const [i,e] of b.events.entries()){
        assert.equal(e.id,++current.calls);assert.equal(e.threw,undefined);assert.equal(e.argumentCount,1);assert.equal(e.callbackType,'function');
        assert(t<=e.at && e.at<=e.end && e.end<=b.after.at);t=e.end;
        if(i===0)assert(e.stack?.includes('Backend render arrival'));else assert.equal(e.stack,undefined);
        if(e.id<=b.measured.state.calls){assert(e.end<=b.measured.at);measured++;}
      }
      assert.deepEqual(current,b.after.state);assert.equal(measured,b.measured.state.calls);backendLast=current;
      assert.equal(b.events.length,requestPushes.length);
      const arrivals=b.events.filter(e=>e.id<=b.measured.state.calls);
      assert.equal(arrivals.length,operation.length);
      const lastArrival=arrivals.at(-1)?.at;
      backendTiming={arrivals:arrivals.length,arrivalSpanMs:arrivals.length?lastArrival-arrivals[0].at:null,
        synchronousMs:arrivals.reduce((sum,e)=>sum+e.end-e.at,0),
        firstAckAfterLastArrivalMs:ackInputs.length&&arrivals.length?ackInputs[0].at-lastArrival:null,
        lastArrivalToTriggerMs:triggers.length&&arrivals.length?triggers[0].at-lastArrival:null,
        firstArrivalAfterViewMarkMs:arrivals.length?arrivals[0].at-b.before.at:null,
        sampledOrigin:b.events[0]?.stack??null};
    }
    result.steps.push({n:check.n,id:check.id,callbackMs:raw.trace.callbackMs,requests:operation.length,
      operationFrames:operationSends.reduce((sum,e)=>sum+e.event.frames.length,0),operationSends:operationSends.length,
      queueWaitMs:distribution(operation.map(e=>e.send.at-e.push.at)),
      sendSynchronousMs:operationSends.reduce((sum,e)=>sum+e.event.end-e.event.at,0),
      firstReceiveAfterLastSendEndMs:maxSendEnd===null?null:minReceive-maxSendEnd,
      sendToReceiveMs:distribution(operation.map(e=>e.receive.at-e.send.at)),
      backend:backendTiming,
      view:{triggers:triggers.length,triggerSynchronousMs:triggers.reduce((sum,e)=>sum+e.end-e.at,0),
        firstAckBeforeLastTriggerMs:ackInputs.length&&triggers.length?triggers.at(-1).at-ackInputs[0].at:null},
      allStep:{frames:pushed.length,sends:sent.length,renderRequests:requestPushes.length,viewTriggers:v.events.length}});
    totals.frames+=pushed.length;totals.sends+=sent.length;totals.renders+=requestPushes.length;totals.callbacks+=requestReceives.length;totals.viewTriggers+=v.events.length;
  }
  assert.equal(result.steps.length,42);assert.deepEqual(p.queueTimingRestored,{...last,owned:false,restored:true});
  assert.deepEqual(p.viewRenderRestored,{...viewLast,owned:false,restored:true});
  if(backendSource)assert.deepEqual(p.backendRenderRestored,{...backendLast,owned:false,restored:true});
  result.totals=totals;result.buildId=p.project.buildId;result.pids=p.pidsAfter;
  await verifyHashes(root,result.inputs);result.artifacts=await hashFiles(run.results,['analyzer.mjs','replay.mjs']);result.state='complete';completeRun(run);
} catch(error){result.state='failed';result.error=error.stack;failRun(run,error);process.exitCode=1;}
finally{await writeFile(path.join(run.results,'analysis.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({directory:run.results,state:result.state,steps:result.steps.length,error:result.error}));}
