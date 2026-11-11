import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const sdkHash = 'a24f76aae046edfa52ada63ce7805ef2497d6f9ec88941456483a3c971da331b';
const sha = source => createHash('sha256').update(source).digest('hex');

// Produces reviewable offline classes only; never installs or evaluates them.
export function prepareInspectorInputSDKCandidate(source) {
  assert.equal(sha(source), sdkHash, 'Input candidate requires the pinned SDK source');
  const extract = (prefix, retained, suffix) => {
    assert.equal(source.split(prefix).length, 2);
    const start = source.indexOf(prefix) + prefix.length - retained.length;
    const end = source.indexOf(suffix, start); assert(end > start);
    return source.slice(start, end);
  };
  const replace = (text, before, after) => {
    assert.equal(text.split(before).length, 2, 'Candidate patch boundary must occur exactly once');
    return text.replace(before, () => after);
  };
  const originalRecorder = extract('t.UIRecorder=class{', 'class{', '},5299:(e,t,n)=>');
  const originalReplayer = extract('const o=new class{constructor(){this._isReplay',
    'class{constructor(){this._isReplay', ';t.replayer=o}');
  let recorder = replace(originalRecorder, 'async recordEvent(e,t){const n=',
    'async recordEvent(e,t){const internal=e?.$$??e;if("input"===t.type&&"INPUT"===internal?.tagName){for(let host=internal.parentElement;host;host=host.parentElement){if(host.tagName?.startsWith("WX-")){if("WX-INPUT"===host.tagName&&host.__wxElement?.$?.input===internal)return;break}}}const n=');
  recorder = replace(recorder,
    'async formatInput(e,t){const n=t.type;if(!["input","confirm","touchstart","touchend","tap"].includes(n))return;const i=await r.domFinder.getDomInfo(e,n);',
    'async formatInput(e,t){const n=t.type;if(!["input","confirm","touchstart","touchend","tap"].includes(n))return;const nativeInput="input"===n&&"WX-INPUT"===e?.tagName?e.__wxElement?.$?.input:void 0;const inputValue=nativeInput?.value;const i=await r.domFinder.getDomInfo(e,n);');
  recorder = replace(recorder, 'value:t.target.value,tagName:i.tagName',
    'value:nativeInput?inputValue:t.target.value,tagName:i.tagName');
  const originalNativeBranch = 't.value=e.value;const n=t?.__wxElement?.$?.input;if(n){n.value=e.value;const t=document.createEvent("Event");t.initEvent("input",!0,!0),n.dispatchEvent(t)}';
  const nativeBranch = 'if("WX-INPUT"===o.tagName){const n=t?.__wxElement?.$?.input;if(n?.isConnected&&"function"==typeof n.dispatchEvent){n.value=e.value;const a=document.createEvent("Event");a.initEvent("input",!0,!0),n.dispatchEvent(a);setTimeout(()=>{const e=document.createEvent("Event");e.initEvent("blur",!0,!0),t.dispatchEvent(e),t.__wxElement?.$?.input?.dispatchEvent(e)},100);return{targetUsed:s}}t.value=e.value;}else{' + originalNativeBranch + '}';
  let replayer = replace(originalReplayer, originalNativeBranch, nativeBranch);
  const fallbackBlur = 'window.exparser.Event.dispatchEvent(t,r),"input"===e.command&&setTimeout(()=>{const e=document.createEvent("Event");e.initEvent("blur",!0,!0),t.dispatchEvent(e),t.__wxElement?.$?.input?.dispatchEvent(e)},100)';
  replayer = replace(replayer, fallbackBlur,
    'window.exparser.Event.dispatchEvent(t,r),"input"===e.command&&setTimeout(()=>{const e=document.createEvent("Event");e.initEvent("blur",!0,!0),t.dispatchEvent(e);const n=t.__wxElement?.$?.input;if("WX-INPUT"!==o.tagName||"function"==typeof n?.dispatchEvent)n?.dispatchEvent(e)},100)');
  return { sdkHash, originalRecorder, originalReplayer, recorder, replayer,
    hashes: { originalRecorder: sha(originalRecorder), originalReplayer: sha(originalReplayer),
      recorder: sha(recorder), replayer: sha(replayer) },
    limits: 'Offline diagnostic candidate for the pinned exparser WX-INPUT path only. No installation, live singleton or closure binding, descriptor restoration, full IDE, physical input, performance or default enablement proof.' };
}
