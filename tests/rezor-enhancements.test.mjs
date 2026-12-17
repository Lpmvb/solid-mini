import test from 'node:test';
import assert from 'node:assert/strict';
import { SourceMap } from 'node:module';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  createEffect, createGlobalContext, createRoot, createSignal, defineComponent, definePage,
  flush, getOwner, onAddToFavorites, onAttached, onCleanup, onDetached, onError, onHide, onLoad,
  onMove, onPageScroll, onPullDownRefresh, onReachBottom, onReady, onResize, onRouteDone,
  onSaveExitState, onShareAppMessage, onShareTimeline, onShow, onTabItemTap, onUnload,
  runWithOwner, useGlobalContext, useHostContext, useInstance, visibleRange,
} from '../dist/index.js';
import { mountComponent, mountPage, projectColumns, template } from '../dist/renderer.js';
import { createBridge } from '../dist/bridge.js';
import { buildApp, buildComponent, buildPage } from '../compiler/index.mjs';
import { loadConfig } from '../compiler/config.mjs';
import { appGuest } from './helpers/app-guest.mjs';
import { tsxGuest } from './helpers/tsx-guest.mjs';

const isDev = process.execArgv.includes('--conditions=development');
const temporary = await mkdtemp(path.join(tmpdir(), 'solid-mini-rezor-'));
test.after(() => rm(temporary, { recursive: true, force: true }));

let pageDefinition;
let componentDefinition;
globalThis.Page = options => { pageDefinition = options; };
globalThis.Component = options => { componentDefinition = options; };

function mockHost(extra = {}) {
  const patches = [];
  const instance = {
    data: {},
    setData(patch, done) {
      patches.push(JSON.parse(JSON.stringify(patch)));
      done?.();
    },
    groupSetData(cb) { cb(); },
    ...extra,
  };
  return { instance, patches };
}

function captureWarnings(fn) {
  const warnings = [];
  const original = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    return { result: fn(), warnings };
  } finally {
    console.warn = original;
  }
}

test('page lifecycle hooks fire in order unowned and honor PageConfig gating and dev warnings', () => {
  const order = [];
  definePage(() => {
    onPullDownRefresh(() => { assert.equal(getOwner(), null); order.push('pullDownRefresh'); });
    onReachBottom(() => { order.push('reachBottom'); });
    onResize(opt => { order.push(['resize', opt.size.windowWidth]); });
    onTabItemTap(opt => { order.push(['tab', opt.index]); });
    onRouteDone(() => { order.push('routeDone'); });
  });
  const defaultNative = pageDefinition;
  assert.equal('onPageScroll' in defaultNative, false);
  assert.equal('onShareAppMessage' in defaultNative, false);
  assert.equal('onShareTimeline' in defaultNative, false);
  assert.equal('onPullDownRefresh' in defaultNative, true);
  assert.equal('onReachBottom' in defaultNative, true);
  assert.equal('onAddToFavorites' in defaultNative, true);
  assert.equal('onResize' in defaultNative, true);
  assert.equal('onTabItemTap' in defaultNative, true);
  assert.equal('onSaveExitState' in defaultNative, true);
  assert.equal('onRouteDone' in defaultNative, true);

  const p1 = mockHost();
  defaultNative.onLoad.call(p1.instance, {});
  defaultNative.onPullDownRefresh.call(p1.instance);
  defaultNative.onReachBottom.call(p1.instance);
  defaultNative.onResize.call(p1.instance, { size: { windowWidth: 375, windowHeight: 667 } });
  defaultNative.onTabItemTap.call(p1.instance, { index: '1', pagePath: 'pages/home/index', text: 'Home' });
  defaultNative.onRouteDone.call(p1.instance);
  assert.deepEqual(order, ['pullDownRefresh', 'reachBottom', ['resize', 375], ['tab', '1'], 'routeDone']);
  // Default return values when return-value hooks are unregistered
  assert.deepEqual(defaultNative.onAddToFavorites.call(p1.instance, { webviewUrl: '' }), {});
  assert.deepEqual(defaultNative.onSaveExitState.call(p1.instance), { data: undefined });
  defaultNative.onUnload.call(p1.instance);

  // Registering gated hooks without PageConfig switches warns in development mode
  const gatedWarn = captureWarnings(() => {
    definePage(() => {
      onPageScroll(() => {});
      onShareAppMessage(() => ({ title: 'nope' }));
      onShareTimeline(() => ({ title: 'nope' }));
    });
    const p2 = mockHost();
    pageDefinition.onLoad.call(p2.instance, {});
    pageDefinition.onUnload.call(p2.instance);
  });
  if (isDev) {
    assert.equal(gatedWarn.warnings.length, 3);
    assert.match(gatedWarn.warnings[0], /listenPageScroll/);
    assert.match(gatedWarn.warnings[1], /canShareToOthers/);
    assert.match(gatedWarn.warnings[2], /canShareToTimeline/);
  } else {
    assert.equal(gatedWarn.warnings.length, 0);
  }
});

test('gated page hooks mount when enabled, return first callback result, and warn on duplicate registration in dev', () => {
  const scrolls = [];
  let secondCalled = 0;
  const { warnings } = captureWarnings(() => {
    definePage(() => {
      onPageScroll(opt => scrolls.push(opt.scrollTop));
      onShareAppMessage(opt => ({ title: `share:${opt.from}`, path: '/pages/home/index' }));
      onShareAppMessage(() => { secondCalled++; return { title: 'second' }; });
      onShareTimeline(() => ({ title: 'timeline-1' }));
      onShareTimeline(() => { secondCalled++; return { title: 'timeline-2' }; });
      onAddToFavorites(opt => ({ title: `fav:${opt.webviewUrl ?? ''}` }));
      onAddToFavorites(() => { secondCalled++; return { title: 'fav-2' }; });
      onSaveExitState(() => ({ data: { step: 3 }, expireTimeStamp: 12345 }));
      onSaveExitState(() => { secondCalled++; return { data: { step: 99 } }; });
    }, { listenPageScroll: true, canShareToOthers: true, canShareToTimeline: true });

    const native = pageDefinition;
    assert.equal('onPageScroll' in native, true);
    assert.equal('onShareAppMessage' in native, true);
    assert.equal('onShareTimeline' in native, true);

    const h = mockHost();
    native.onLoad.call(h.instance, {});
    native.onPageScroll.call(h.instance, { scrollTop: 120 });
    assert.deepEqual(scrolls, [120]);
    assert.deepEqual(native.onShareAppMessage.call(h.instance, { from: 'button' }), {
      title: 'share:button',
      path: '/pages/home/index',
    });
    assert.deepEqual(native.onShareTimeline.call(h.instance), { title: 'timeline-1' });
    assert.deepEqual(native.onAddToFavorites.call(h.instance, { webviewUrl: 'https://example.com' }), {
      title: 'fav:https://example.com',
    });
    assert.deepEqual(native.onSaveExitState.call(h.instance), { data: { step: 3 }, expireTimeStamp: 12345 });
    assert.equal(secondCalled, 0);
    native.onUnload.call(h.instance);
  });

  if (isDev) {
    assert.equal(warnings.length, 4);
    assert.match(warnings[0], /onShareAppMessage/);
    assert.match(warnings[1], /onShareTimeline/);
    assert.match(warnings[2], /onAddToFavorites/);
    assert.match(warnings[3], /onSaveExitState/);
  } else {
    assert.equal(warnings.length, 0);
  }

  // Enabled gated share hooks with no registered callback return default {}
  definePage(() => {}, { canShareToOthers: true, canShareToTimeline: true });
  const emptyHost = mockHost();
  pageDefinition.onLoad.call(emptyHost.instance, {});
  assert.deepEqual(pageDefinition.onShareAppMessage.call(emptyHost.instance, { from: 'menu' }), {});
  assert.deepEqual(pageDefinition.onShareTimeline.call(emptyHost.instance), {});
  pageDefinition.onUnload.call(emptyHost.instance);
});

test('component lifecycle hooks cover moved, error, resize and routeDone with strict scope checks', () => {
  const events = [];
  const err = new Error('boom');
  defineComponent({
    setup() {
      onAttached(() => events.push('attached'));
      onReady(() => events.push('ready'));
      onMove(() => events.push('moved'));
      onShow(() => events.push('show'));
      onResize(opt => events.push(['resize', opt.size.windowHeight]));
      onRouteDone(() => events.push('routeDone'));
      onError(e => events.push(['error', e]));
      onHide(() => events.push('hide'));
      onDetached(() => events.push('detached'));
    },
  });
  const native = componentDefinition;
  const h = mockHost({ properties: {} });
  native.lifetimes.attached.call(h.instance);
  native.lifetimes.ready.call(h.instance);
  native.lifetimes.moved.call(h.instance);
  native.pageLifetimes.show.call(h.instance);
  native.pageLifetimes.resize.call(h.instance, { size: { windowWidth: 400, windowHeight: 800 } });
  native.pageLifetimes.routeDone.call(h.instance);
  native.lifetimes.error.call(h.instance, err);
  native.pageLifetimes.hide.call(h.instance);
  native.lifetimes.detached.call(h.instance);
  assert.deepEqual(events, [
    'attached', 'ready', 'moved', 'show', ['resize', 800], 'routeDone', ['error', err], 'hide', 'detached',
  ]);

  // Scope enforcement: component-only hooks reject in page, page-only hooks reject in component
  definePage(() => { onMove(() => {}); });
  assert.throws(() => pageDefinition.onLoad.call(mockHost().instance, {}), /onMove must be registered synchronously in component setup/);
  definePage(() => { onError(() => {}); });
  assert.throws(() => pageDefinition.onLoad.call(mockHost().instance, {}), /onError must be registered synchronously in component setup/);
  defineComponent({ setup() { onPullDownRefresh(() => {}); } });
  assert.throws(() => componentDefinition.lifetimes.attached.call(mockHost({ properties: {} }).instance), /onPullDownRefresh must be registered synchronously in page setup/);
});

test('mountPage forwards PageConfig switches and mountComponent forwards behaviors/externalClasses/relations', () => {
  mountPage(() => template('p', {}, {}, {}), {
    listenPageScroll: true,
    canShareToOthers: true,
  });
  assert.equal('onPageScroll' in pageDefinition, true);
  assert.equal('onShareAppMessage' in pageDefinition, true);
  assert.equal('onShareTimeline' in pageDefinition, false);

  mountComponent(() => template('c', {}, {}, {}), {
    behaviors: ['wx://form-field'],
    externalClasses: ['custom-class', 'title-class'],
    relations: { '../parent/index': { type: 'parent' } },
  });
  assert.deepEqual(componentDefinition.behaviors, ['wx://form-field']);
  assert.deepEqual(componentDefinition.externalClasses, ['custom-class', 'title-class']);
  assert.deepEqual(componentDefinition.relations, { '../parent/index': { type: 'parent' } });

  mountComponent(() => template('c', {}, {}, {}));
  assert.equal('behaviors' in componentDefinition, false);
  assert.equal('externalClasses' in componentDefinition, false);
  assert.equal('relations' in componentDefinition, false);
});

test('useHostContext binds safe native methods to host and excludes setData and groupSetData', () => {
  assert.throws(() => useHostContext(), /useHostContext must be called synchronously in setup/);

  const calls = [];
  let ctx;
  let rawInstance;
  defineComponent({
    setup() {
      rawInstance = useInstance();
      ctx = useHostContext();
      assert.equal(ctx, useHostContext());
    },
  });
  const h = mockHost({
    properties: {},
    triggerEvent(name, detail) { calls.push(['triggerEvent', this, name, detail]); },
    createSelectorQuery() { calls.push(['createSelectorQuery', this]); return 'query'; },
    createIntersectionObserver(opts) { calls.push(['createIntersectionObserver', this, opts]); return 'io'; },
    createMediaQueryObserver() { calls.push(['createMediaQueryObserver', this]); return 'mq'; },
    selectComponent(sel) { calls.push(['selectComponent', this, sel]); return 'comp'; },
    selectAllComponents(sel) { calls.push(['selectAllComponents', this, sel]); return ['a']; },
    selectOwnerComponent() { calls.push(['selectOwnerComponent', this]); return 'owner'; },
    getRelationNodes(key) { calls.push(['getRelationNodes', this, key]); return ['node']; },
    getTabBar() { calls.push(['getTabBar', this]); return 'tab'; },
    getPageId() { calls.push(['getPageId', this]); return 'page-42'; },
    animate(sel, frames, dur) { calls.push(['animate', this, sel, frames.length, dur]); },
    clearAnimation(sel) { calls.push(['clearAnimation', this, sel]); },
    getOpenerEventChannel() { calls.push(['getOpenerEventChannel', this]); return 'chan'; },
  });
  componentDefinition.lifetimes.attached.call(h.instance);

  // useInstance still exposes full host including setData/groupSetData
  assert.equal(rawInstance, h.instance);
  assert.equal(typeof rawInstance.setData, 'function');
  assert.equal(typeof rawInstance.groupSetData, 'function');

  // useHostContext strictly excludes setData and groupSetData
  assert.equal('setData' in ctx, false);
  assert.equal('groupSetData' in ctx, false);
  assert.equal(ctx.setData, undefined);
  assert.equal(ctx.groupSetData, undefined);
  assert.equal(Object.isFrozen(ctx), true);

  // Destructured methods keep `this` bound to the host
  const {
    triggerEvent, createSelectorQuery, createIntersectionObserver, createMediaQueryObserver,
    selectComponent, selectAllComponents, selectOwnerComponent, getRelationNodes,
    getTabBar, getPageId, animate, clearAnimation, getOpenerEventChannel,
  } = ctx;
  triggerEvent('change', { value: 1 });
  assert.equal(createSelectorQuery(), 'query');
  assert.equal(createIntersectionObserver({ thresholds: [0] }), 'io');
  assert.equal(createMediaQueryObserver(), 'mq');
  assert.equal(selectComponent('#a'), 'comp');
  assert.deepEqual(selectAllComponents('.item'), ['a']);
  assert.equal(selectOwnerComponent(), 'owner');
  assert.deepEqual(getRelationNodes('../group'), ['node']);
  assert.equal(getTabBar(), 'tab');
  assert.equal(getPageId(), 'page-42');
  animate('.box', [{ opacity: 0 }, { opacity: 1 }], 300);
  clearAnimation('.box');
  assert.equal(getOpenerEventChannel(), 'chan');

  assert.equal(calls.length, 13);
  for (const entry of calls) assert.equal(entry[1], h.instance);

  componentDefinition.lifetimes.detached.call(h.instance);
  // Calling bound methods after host disposal safely no-ops without invoking the detached instance
  assert.equal(triggerEvent('after-detach', { value: 2 }), undefined);
  assert.equal(getPageId(), undefined);
  assert.equal(calls.length, 13);

  // Missing optional methods are omitted rather than undefined placeholders
  let minimalCtx;
  definePage(() => { minimalCtx = useHostContext(); });
  const minimal = mockHost();
  pageDefinition.onLoad.call(minimal.instance, {});
  assert.deepEqual(Object.keys(minimalCtx), []);
  assert.equal('setData' in minimalCtx, false);
  pageDefinition.onUnload.call(minimal.instance);
});

test('createGlobalContext and useGlobalContext propagate across isolated roots, revert on cleanup, and warn on provider conflict', () => {
  const Theme = createGlobalContext('light');
  assert.equal(Theme.defaultValue, 'light');
  assert.throws(() => useGlobalContext({}), TypeError);
  assert.throws(() => useGlobalContext(Theme, 'dark'), /reactive owner/);

  // Consumer reads default before any provider mounts
  const observed = [];
  let consumerSetupRuns = 0;
  defineComponent({
    setup() {
      consumerSetupRuns++;
      const theme = useGlobalContext(Theme);
      createEffect(() => theme(), value => { observed.push(value); });
    },
  });
  const compDef = componentDefinition;
  const compHost = mockHost({ properties: {} });
  compDef.lifetimes.attached.call(compHost.instance);
  flush();
  assert.deepEqual(observed, ['light']);

  // Page mounts as reactive provider
  let setTheme;
  definePage(() => {
    const [theme, write] = createSignal('dark');
    setTheme = write;
    useGlobalContext(Theme, theme);
  });
  const pageDef = pageDefinition;
  const pageHost = mockHost();
  pageDef.onLoad.call(pageHost.instance, {});
  flush();
  assert.deepEqual(observed, ['light', 'dark']);
  assert.equal(consumerSetupRuns, 1);

  // Fine-grained signal update propagates without re-running consumer setup
  setTheme('solarized');
  flush();
  assert.deepEqual(observed, ['light', 'dark', 'solarized']);
  assert.equal(consumerSetupRuns, 1);

  // Second concurrent provider warns in dev and its writes (initial and later) are ignored
  let setConflict;
  const conflict = captureWarnings(() => {
    const disposeConflict = createRoot(dispose => {
      const [other, write] = createSignal('conflict-1');
      setConflict = write;
      useGlobalContext(Theme, other);
      return dispose;
    });
    flush();
    assert.equal(useGlobalContext(Theme)(), 'solarized');
    setConflict('conflict-2');
    flush();
    assert.equal(useGlobalContext(Theme)(), 'solarized');
    disposeConflict();
    flush();
    assert.equal(useGlobalContext(Theme)(), 'solarized');
  });
  if (isDev) {
    assert.equal(conflict.warnings.length, 1);
    assert.match(conflict.warnings[0], /Multiple active providers/);
  } else {
    assert.equal(conflict.warnings.length, 0);
  }

  // Unloading active provider releases identity and reverts to defaultValue
  pageDef.onUnload.call(pageHost.instance);
  flush();
  assert.deepEqual(observed, ['light', 'dark', 'solarized', 'light']);
  assert.equal(useGlobalContext(Theme)(), 'light');

  // After cleanup, a new static-value provider can mount cleanly with no warning
  const staticMount = captureWarnings(() => {
    const disposeStatic = createRoot(dispose => {
      useGlobalContext(Theme, 'high-contrast');
      return dispose;
    });
    flush();
    assert.equal(useGlobalContext(Theme)(), 'high-contrast');
    disposeStatic();
    flush();
    assert.equal(useGlobalContext(Theme)(), 'light');
  });
  assert.equal(staticMount.warnings.length, 0);

  compDef.lifetimes.detached.call(compHost.instance);
});

test('compiler & config end-to-end: PageConfig switches, component native options, useHostContext, and GlobalContext', async () => {
  const project = path.join(temporary, 'app');
  await mkdir(path.join(project, 'src'), { recursive: true });
  await writeFile(path.join(project, 'src/context.ts'), `
    import { createGlobalContext } from 'solid-mini';
    export const ThemeContext = createGlobalContext('light', 'e2e:theme');
  `);
  await writeFile(path.join(project, 'src/home.tsx'), `
    import { createSignal } from 'solid-js';
    import { onPageScroll, onShareAppMessage, onShareTimeline, useGlobalContext } from 'solid-mini';
    import { ThemeContext } from './context.js';
    export default function Home() {
      const [scroll, setScroll] = createSignal(0);
      const [theme, setTheme] = createSignal('dark');
      useGlobalContext(ThemeContext, theme);
      onPageScroll(opt => setScroll(opt.scrollTop));
      onShareAppMessage(opt => ({ title: 'home-' + opt.from, path: '/pages/home/index' }));
      onShareTimeline(() => ({ title: 'home-timeline' }));
      return <view>
        <text id="scroll">{scroll()}</text>
        <button id="toggle" onTap={() => setTheme(t => (t === 'dark' ? 'warm' : 'dark'))}>toggle</button>
      </view>;
    }
  `);
  await writeFile(path.join(project, 'src/plain.tsx'), `
    export default function Plain() { return <text>plain</text>; }
  `);
  await writeFile(path.join(project, 'src/badge.tsx'), `
    import { onMove, onError, onResize, onRouteDone, useGlobalContext, useHostContext } from 'solid-mini';
    import { ThemeContext } from './context.js';
    export default function Badge(props: { label: string }) {
      const host = useHostContext();
      const theme = useGlobalContext(ThemeContext);
      onMove(() => host.triggerEvent?.('moved', { label: props.label }));
      onError(err => host.triggerEvent?.('errored', { message: String(err) }));
      onResize(opt => host.triggerEvent?.('resized', { width: opt.size.windowWidth }));
      onRouteDone(() => host.triggerEvent?.('routed', { ok: true }));
      return <view class="custom-class">
        <text id="badge-theme">{theme()}</text>
        <button id="emit" onTap={() => host.triggerEvent?.('ping', { safe: !('setData' in host) && !('groupSetData' in host) })}>emit</button>
      </view>;
    }
  `);
  const configPath = path.join(project, 'solid-mini.config.mjs');
  await writeFile(configPath, `export default {
    outdir: 'miniprogram',
    pages: {
      'pages/home/index': {
        entry: 'src/home.tsx',
        listenPageScroll: true,
        canShareToOthers: true,
        canShareToTimeline: true,
        config: {
          navigationBarTitleText: 'Home',
          usingComponents: { 'x-badge': '/components/badge/index' },
        },
      },
      'pages/plain/index': {
        entry: 'src/plain.tsx',
      },
    },
    components: {
      'components/badge/index': {
        entry: 'src/badge.tsx',
        properties: { label: String },
        options: { styleIsolation: 'apply-shared' },
        behaviors: ['wx://form-field'],
        externalClasses: ['custom-class', 'label-class'],
        relations: { '../group/index': { type: 'parent' } },
      },
    },
  };
`);

  const loaded = await loadConfig(configPath);
  const built = await buildApp({ ...loaded, development: isDev });

  // Page JSON must stay clean WeChat JSON without leaking non-WeChat switch flags
  const homeJson = JSON.parse(await readFile(path.join(built.outdir, 'pages/home/index.json'), 'utf8'));
  assert.equal(homeJson.navigationBarTitleText, 'Home');
  assert.equal('listenPageScroll' in homeJson, false);
  assert.equal('canShareToOthers' in homeJson, false);
  assert.equal('canShareToTimeline' in homeJson, false);

  const g = appGuest(built);
  g.load(built.entries['pages/home/index'].javascript);
  g.load(built.entries['pages/plain/index'].javascript);
  g.load(built.entries['components/badge/index'].javascript);

  const [homePage, plainPage] = g.pages;
  const [badgeComp] = g.components;

  // Verify PageConfig switches
  assert.equal('onPageScroll' in homePage, true);
  assert.equal('onShareAppMessage' in homePage, true);
  assert.equal('onShareTimeline' in homePage, true);
  assert.equal('onPageScroll' in plainPage, false);
  assert.equal('onShareAppMessage' in plainPage, false);
  assert.equal('onShareTimeline' in plainPage, false);

  const plain = value => JSON.parse(JSON.stringify(value));
  // Verify native component options passthrough
  assert.deepEqual(plain(badgeComp.behaviors), ['wx://form-field']);
  assert.deepEqual(plain(badgeComp.externalClasses), ['custom-class', 'label-class']);
  assert.deepEqual(plain(badgeComp.relations), { '../group/index': { type: 'parent' } });

  // Mount page + independent native component and verify GlobalContext + hooks + useHostContext
  const pHost = g.host();
  const cHost = g.host({ label: 'v1' });
  homePage.onLoad.call(pHost.target, {});
  badgeComp.lifetimes.attached.call(cHost.target);
  g.runtime.flush();

  assert.equal(JSON.stringify(cHost.target.data.__sm).includes('"dark"'), true);
  homePage.onPageScroll.call(pHost.target, { scrollTop: 88 });
  g.runtime.flush();
  assert.equal(JSON.stringify(pHost.target.data.__sm).includes('88'), true);
  assert.deepEqual(plain(homePage.onShareAppMessage.call(pHost.target, { from: 'menu' })), {
    title: 'home-menu',
    path: '/pages/home/index',
  });
  assert.deepEqual(plain(homePage.onShareTimeline.call(pHost.target)), { title: 'home-timeline' });

  // Component new lifetimes + pageLifetimes fire via useHostContext().triggerEvent
  badgeComp.lifetimes.moved.call(cHost.target);
  badgeComp.lifetimes.error.call(cHost.target, 'err-1');
  badgeComp.pageLifetimes.resize.call(cHost.target, { size: { windowWidth: 390, windowHeight: 844 } });
  badgeComp.pageLifetimes.routeDone.call(cHost.target);
  assert.deepEqual(cHost.events, [
    { name: 'moved', detail: { label: 'v1' } },
    { name: 'errored', detail: { message: 'err-1' } },
    { name: 'resized', detail: { width: 390 } },
    { name: 'routed', detail: { ok: true } },
  ]);

  // Toggle theme via page button -> component updates reactively across native root
  const pageButton = pHost.target.data.__sm;
  const tapId = pageButton.e0 ?? 'e0';
  pHost.target.__sm_event({ type: 'tap', currentTarget: { dataset: { smTap: tapId } }, detail: {} });
  g.runtime.flush();
  assert.equal(JSON.stringify(cHost.target.data.__sm).includes('"warm"'), true);

  // Component button verifies useHostContext excludes setData/groupSetData
  const badgeWxml = await readFile(built.entries['components/badge/index'].wxml, 'utf8');
  const fixedTap = badgeWxml.match(/id="emit"[^>]*data-sm-tap="([^"{]+)"/)?.[1]
    ?? badgeWxml.match(/data-sm-tap="([^"{]+)"[^>]*id="emit"/)?.[1];
  const compTapId = fixedTap ?? cHost.target.data.__sm.e0;
  cHost.target.__sm_event({ type: 'tap', currentTarget: { dataset: { smTap: compTapId } }, detail: {} });
  assert.deepEqual(cHost.events.at(-1), { name: 'ping', detail: { safe: true } });

  // Unload page -> component reverts to defaultValue 'light'
  homePage.onUnload.call(pHost.target);
  g.runtime.flush();
  assert.equal(JSON.stringify(cHost.target.data.__sm).includes('"light"'), true);
  badgeComp.lifetimes.detached.call(cHost.target);
  assert.deepEqual(g.errors, []);
});

test('config layer rejects invalid behaviors, externalClasses, relations and PageConfig switch types', async () => {
  const dir = path.join(temporary, 'invalid-config');
  await mkdir(dir, { recursive: true });
  const compEntry = path.join(dir, 'comp.tsx');
  const pageEntry = path.join(dir, 'page.tsx');
  await writeFile(compEntry, 'export default () => <view/>;');
  await writeFile(pageEntry, 'export default () => <view/>;');

  const invalidCases = [
    { name: 'behaviors-not-array', body: "export default { components: { 'components/a/index': { entry: 'comp.tsx', behaviors: 'wx://form-field' } } };", match: /behaviors must be an array of strings/ },
    { name: 'behaviors-non-string', body: "export default { components: { 'components/a/index': { entry: 'comp.tsx', behaviors: [123] } } };", match: /behaviors must be an array of strings/ },
    { name: 'behaviors-fn', body: "export default { components: { 'components/a/index': { entry: 'comp.tsx', behaviors: [() => {}] } } };", match: /behaviors must be an array of strings/ },
    { name: 'externalClasses-bad', body: "export default { components: { 'components/a/index': { entry: 'comp.tsx', externalClasses: 'foo' } } };", match: /externalClasses must be an array of strings/ },
    { name: 'externalClasses-non-str', body: "export default { components: { 'components/a/index': { entry: 'comp.tsx', externalClasses: [null] } } };", match: /externalClasses must be an array of strings/ },
    { name: 'relations-array', body: "export default { components: { 'components/a/index': { entry: 'comp.tsx', relations: [] } } };", match: /relations must be a plain object/ },
    { name: 'relations-entry-bad', body: "export default { components: { 'components/a/index': { entry: 'comp.tsx', relations: { '../b': 'parent' } } } };", match: /relations\["\.\.\/b"\] must be a plain object/ },
    { name: 'relations-fn', body: "export default { components: { 'components/a/index': { entry: 'comp.tsx', relations: { '../b': { type: 'parent', linked() {} } } } } };", match: /plain JSON values/ },
    { name: 'page-switch-non-bool', body: "export default { pages: { 'pages/a/index': { entry: 'page.tsx', listenPageScroll: 'yes' } } };", match: /listenPageScroll must be a boolean/ },
  ];

  for (const item of invalidCases) {
    const file = path.join(dir, `${item.name}.mjs`);
    await writeFile(file, item.body);
    await assert.rejects(loadConfig(file), item.match, item.name);
  }

  // Programmatic buildApp / buildComponent / buildPage also reject invalid types
  await assert.rejects(
    buildComponent({ entry: compEntry, outdir: path.join(dir, 'out-b'), behaviors: [42] }),
    /behaviors must be an array of strings/,
  );
  await assert.rejects(
    buildComponent({ entry: compEntry, outdir: path.join(dir, 'out-e'), externalClasses: 'cls' }),
    /externalClasses must be an array of strings/,
  );
  await assert.rejects(
    buildComponent({ entry: compEntry, outdir: path.join(dir, 'out-r'), relations: { '../p': { linked() {} } } }),
    /plain JSON values/,
  );
  await assert.rejects(
    buildPage({ entry: pageEntry, outdir: path.join(dir, 'out-p'), canShareToOthers: 1 }),
    /canShareToOthers must be a boolean/,
  );
  await assert.rejects(
    buildApp({
      root: dir,
      outdir: 'out-app',
      pages: { 'pages/a/index': { entry: 'page.tsx' } },
      components: { 'components/a/index': { entry: 'comp.tsx', relations: null } },
    }),
    /relations must be a plain object/,
  );

  // Prototype-pollution keys in relations are rejected at both config and runtime layers
  await assert.rejects(
    buildComponent({ entry: compEntry, outdir: path.join(dir, 'out-proto'), relations: JSON.parse('{"__proto__":{"type":"parent"}}') }),
    /Unsafe relation key/,
  );
  await assert.rejects(
    buildComponent({ entry: compEntry, outdir: path.join(dir, 'out-proto2'), relations: { '../p': JSON.parse('{"constructor":"bad"}') } }),
    /Unsafe config key/,
  );
  assert.throws(() => defineComponent({ behaviors: 'bad', setup() {} }), /behaviors must be an array of strings/);
  assert.throws(() => defineComponent({ externalClasses: [1], setup() {} }), /externalClasses must be an array of strings/);
  assert.throws(() => defineComponent({ relations: JSON.parse('{"__proto__":{}}'), setup() {} }), /Unsafe component relation key/);
  const srcBehaviors = ['wx://form-field'];
  const srcRelations = { '../p': { type: 'parent' } };
  defineComponent({ behaviors: srcBehaviors, relations: srcRelations, setup() {} });
  srcBehaviors.push('mutated');
  srcRelations['../p'].type = 'child';
  assert.deepEqual(componentDefinition.behaviors, ['wx://form-field']);
  assert.deepEqual(componentDefinition.relations, { '../p': { type: 'parent' } });
});

test('review regressions: GlobalContext first-frame sync, key defaultValue mismatch warning, and unowned hook registration', () => {
  // P2-5: Same-page provider value is visible on synchronous first frame without flashing defaultValue
  const FirstFrame = createGlobalContext('light');
  mountPage(() => {
    useGlobalContext(FirstFrame, 'dark');
    const theme = useGlobalContext(FirstFrame);
    return template('page', { theme }, {}, {});
  });
  const h = mockHost();
  pageDefinition.onLoad.call(h.instance, {});
  assert.equal(h.patches.length, 1);
  assert.equal(h.patches[0].__sm.theme, 'dark');
  flush();
  assert.equal(h.patches.length, 1, 'No redundant second setData after settle');
  pageDefinition.onUnload.call(h.instance);

  // Unsynced provider disposed before flush reverts consumer cleanly
  const Ephemeral = createGlobalContext('base');
  const seen = [];
  const stopConsumer = createRoot(dispose => {
    const read = useGlobalContext(Ephemeral);
    createEffect(() => read(), value => { seen.push(value); });
    return dispose;
  });
  const stopProvider = createRoot(dispose => {
    useGlobalContext(Ephemeral, 'temp');
    return dispose;
  });
  assert.equal(useGlobalContext(Ephemeral)(), 'temp');
  stopProvider();
  flush();
  assert.equal(useGlobalContext(Ephemeral)(), 'base');
  assert.equal(seen.at(-1), 'base');
  stopConsumer();

  // P2-6: Key reuse with different defaultValue warns in dev mode
  const key = 'rezor:dup-default-test';
  const c1 = createGlobalContext('a', key);
  const dup = captureWarnings(() => createGlobalContext('b', key));
  assert.equal(dup.result, c1);
  if (isDev) {
    assert.equal(dup.warnings.length, 1);
    assert.match(dup.warnings[0], /different defaultValue/);
  } else {
    assert.equal(dup.warnings.length, 0);
  }

  // P2-7: Hook registered inside runWithOwner(null, ...) during setup does not fail on onCleanup
  let shown = 0;
  definePage(() => {
    runWithOwner(null, () => { onShow(() => { shown++; }); });
  });
  const p = mockHost();
  pageDefinition.onLoad.call(p.instance, {});
  pageDefinition.onShow.call(p.instance);
  assert.equal(shown, 1);
  pageDefinition.onUnload.call(p.instance);
});

test('review regressions: tuple snapshot isolation, VirtualFor source map lines, >31 column textMask, NaN scrollTop, empty pageId', async () => {
  // P1-2: acceptTuple snapshots object cells and normalizes undefined -> null
  const mutable = { a: 1, b: undefined };
  let capturedPatch;
  mountPage(() => template('p', { v0: () => [['k1', mutable]] }, {}, {}, {}, {}, {}, {}, {}, {}, { v0: true }));
  const h = mockHost({
    setData(patch, done) {
      capturedPatch = patch;
      done?.();
    },
  });
  pageDefinition.onLoad.call(h.instance, {});
  flush();
  mutable.a = 999;
  assert.deepEqual(capturedPatch.__sm.v0[0][1], { a: 1, b: null });
  pageDefinition.onUnload.call(h.instance);

  // P1-3: VirtualFor source map keeps exact original line numbers
  const vfDir = path.join(temporary, 'vf-map');
  await mkdir(vfDir, { recursive: true });
  const vfEntry = path.join(vfDir, 'vf.tsx');
  const vfSource = [
    "import { createList, VirtualFor } from 'solid-mini';",
    'export default function Page() {',
    "  const rows = createList([{ id: 1, name: 'one' }], { key: 'id' });",
    "  const markerValue = 'exact-line-check';",
    '  return <view><text>{markerValue}</text><VirtualFor each={rows.rows()} itemHeight={40} height={200}>{row =>',
    '    <text data-id={row.id}>{row.name}</text>}</VirtualFor></view>;',
    '}',
    '',
  ].join('\n');
  await writeFile(vfEntry, vfSource);
  const vfBuilt = await buildPage({ entry: vfEntry, outdir: path.join(vfDir, 'out'), development: isDev });
  const vfCode = await readFile(vfBuilt.javascript, 'utf8');
  const vfMap = new SourceMap(JSON.parse(await readFile(vfBuilt.javascript + '.map', 'utf8')));
  const vfLines = vfCode.split('\n');
  const genLine = vfLines.findIndex(line => line.includes('exact-line-check'));
  const mapped = vfMap.findEntry(genLine, vfLines[genLine].indexOf('exact-line-check'));
  assert.equal(mapped.originalLine, 3);

  // P1-4: Columnar For with 33 columns blanks text column 31 and preserves boolean attr column 32
  const wideEntry = path.join(vfDir, 'wide.tsx');
  const fields = Array.from({ length: 33 }, (_, i) => `f${i}`);
  const rowObj = `{ id: 1, ${fields.map((name, i) => `${name}: ${i === 31 || i === 32 ? 'false' : i}`).join(', ')} }`;
  const cellsJsx = fields.map((name, i) => (
    i === 32
      ? `<view data-last={row.${name}} />`
      : `<text>{row.${name}}</text>`
  )).join('');
  await writeFile(wideEntry, `import { For } from 'solid-js';
import { createList } from 'solid-mini';
export default function Wide() {
  const list = createList([${rowObj}], { key: 'id' });
  return <view><For each={list.rows()}>{row => <view>${cellsJsx}</view>}</For></view>;
}
`);
  const wideBuilt = await buildPage({ entry: wideEntry, outdir: path.join(vfDir, 'wide-out'), development: isDev });
  const g = tsxGuest(wideBuilt);
  g.flush();
  // Column 0 is id (text/attr), column 31 is text (blanked to ''), column 32 is data-last attr (stays false)
  const wideData = g.host.data.__sm;
  const colValues = Array.from({ length: 33 }, (_, i) => wideData[`v${i}`][0]);
  assert.equal(colValues[31], '');
  assert.equal(colValues[32], false);
  g.unload();

  // Direct projectColumns numeric textMask cannot address column 32: it throws instead of wrapping
  const wideRow = () => {
    const out = new Array(33).fill(0);
    out[0] = false;
    out[32] = false;
    return out;
  };
  assert.throws(
    () => projectColumns([], null, [{ a: false, b: false }], wideRow, 33, 1),
    /at most 31 columns/,
  );
  const proj = projectColumns([], null, [{ a: false, b: false }], wideRow, 33, [1]);
  assert.equal(proj.columns[0][0], '');
  assert.equal(proj.columns[32][0], false);

  // P3-3: visibleRange guards NaN scrollTop
  const range = visibleRange(100, NaN, 40, 200, 2);
  assert.equal(range.start, 0);
  assert.equal(range.padTop, 0);
  assert.equal(Number.isFinite(range.padBottom), true);

  // P3-2: Empty string getPageId() does not group unrelated hosts together
  let grouped = 0;
  const mkEmptyPageHost = () => ({
    data: {},
    getPageId: () => '',
    groupSetData(cb) { grouped++; cb(); },
    setData(_patch, done) { done?.(); },
  });
  const b1 = createBridge(mkEmptyPageHost(), () => {});
  const b2 = createBridge(mkEmptyPageHost(), () => {});
  const ch = { prepare: () => ({ patch: { a: 1 }, acknowledge() {}, failed() {} }) };
  b1.submit(ch);
  b2.submit(ch);
  flush();
  assert.equal(grouped, 0);
  b1.stop();
  b2.stop();
});

test('tuple object cells keep their snapshot so a full recompute sends no duplicate patch', () => {
  const nested = { a: 1 };
  const [tick, setTick] = createSignal(0);
  mountPage(() => template('p', {
    v0: () => [['k1', nested, tick() * 0]],
    label: () => `t${tick()}`,
  }, {}, {}, {}, {}, {}, {}, {}, {}, { v0: true }));
  const h = mockHost();
  pageDefinition.onLoad.call(h.instance, {});
  flush();
  const first = h.patches.length;
  setTick(1);
  flush();
  assert.equal(h.patches.length, first + 1);
  const patch = h.patches.at(-1);
  assert.deepEqual(patch, { '__sm.label': 't1' });
  // A changed nested object is not served from the old snapshot.
  nested.a = 2;
  setTick(2);
  flush();
  const changed = h.patches.at(-1);
  assert.equal(Object.keys(changed).some(key => key.startsWith('__sm.v0')), true);
  assert.equal(JSON.stringify(changed).includes('"a":2'), true);
  pageDefinition.onUnload.call(h.instance);
});

test('unsafe config keys are rejected outside relations, and relations copy deeply with the same key guard', async () => {
  const dir = await mkdtemp(path.join(temporary, 'config-safe-'));
  const entryFile = path.join(dir, 'page.tsx');
  await writeFile(entryFile, 'export default () => <view/>;');
  const configFile = path.join(dir, 'config.mjs');
  await writeFile(configFile, `export default {
  pages: { 'pages/home/index': { entry: ${JSON.stringify(entryFile)}, config: JSON.parse('{"__proto__":{"tabBar":1}}') } },
};
`);
  await assert.rejects(loadConfig(configFile), /Unsafe config key/);
  const plainFile = path.join(dir, 'plain.mjs');
  await writeFile(plainFile, `export default {
  pages: { 'pages/home/index': { entry: ${JSON.stringify(entryFile)} } },
  extra: JSON.parse('{"__proto__":{"polluted":1}}'),
};
`);
  await assert.rejects(loadConfig(plainFile), /Unsafe config key/);
  await assert.rejects(
    buildApp({
      root: dir,
      outdir: path.join(dir, 'out'),
      pages: { 'pages/home/index': { entry: entryFile } },
      app: { usingComponents: JSON.parse('{"__proto__":"/x"}') },
    }),
    /Unsafe config key/,
  );
  await assert.rejects(
    buildPage({ entry: entryFile, outdir: path.join(dir, 'out-page'), config: JSON.parse('{"__proto__":{"tabBar":1}}') }),
    /Unsafe config key/,
  );
  await assert.rejects(
    buildComponent({ entry: entryFile, outdir: path.join(dir, 'out-comp'), properties: JSON.parse('{"__proto__":{"type":"Object"}}') }),
    /Unsafe config key/,
  );
  await assert.rejects(
    buildComponent({ entry: entryFile, outdir: path.join(dir, 'out-comp2'), options: JSON.parse('{"__proto__":{"multipleSlots":true}}') }),
    /Unsafe config key/,
  );

  // Runtime relation options copy nested objects and reject nested unsafe keys
  const body = { type: 'parent', nested: { keep: 1 }, linked() {} };
  const source = { '../p': body };
  defineComponent({ relations: source, setup() {} });
  body.nested.keep = 2;
  assert.deepEqual(componentDefinition.relations, { '../p': { type: 'parent', nested: { keep: 1 }, linked: body.linked } });
  assert.equal(typeof componentDefinition.relations['../p'].linked, 'function');
  assert.throws(
    () => defineComponent({ relations: { '../p': { type: 'parent', nested: JSON.parse('{"constructor":1}') } }, setup() {} }),
    /Unsafe component option key/,
  );
});

test('second review regressions: unsynced defaultValue revert, packed.dirty snapshot preservation, wide default textMask, defineComponent options guard', () => {
  // P1: Unsynced provider reverts back to defaultValue before first flush still notifies consumer
  const RevertCtx = createGlobalContext('light');
  const [theme, setTheme] = createSignal('dark');
  mountPage(() => {
    useGlobalContext(RevertCtx, theme);
    const current = useGlobalContext(RevertCtx);
    return template('page', { theme: current }, {}, {});
  });
  const gh = mockHost();
  pageDefinition.onLoad.call(gh.instance, {});
  assert.equal(gh.patches.length, 1);
  assert.equal(gh.patches[0].__sm.theme, 'dark');
  setTheme('light');
  flush();
  assert.equal(gh.patches.length, 2);
  assert.equal(gh.patches[1]['__sm.theme'], 'light');
  pageDefinition.onUnload.call(gh.instance);

  // P1: packed.dirty incremental tuple update preserves clean row snapshots and ignores out-of-range dirty indices
  const raw0 = { a: 1, b: undefined };
  const [packed, setPacked] = createSignal({
    rows: [['k0', raw0], ['k1', { a: 1 }]],
    dirty: null,
  });
  mountPage(() => template('p', { v0: packed }, {}, {}, {}, {}, {}, {}, {}, {}, { v0: true }));
  const th = mockHost();
  pageDefinition.onLoad.call(th.instance, {});
  flush();
  assert.deepEqual(th.patches[0].__sm.v0[0][1], { a: 1, b: null });
  raw0.a = 999;
  setPacked({ rows: [['k0', raw0], ['k1', { a: 2 }]], dirty: [1] });
  flush();
  assert.deepEqual(th.patches.at(-1), { '__sm.v0[1]': ['k1', { a: 2 }] });
  const beforeNoop = th.patches.length;
  // Clean index 0 must still match its initial { a: 1, b: null } snapshot, not mutated raw0
  setPacked([['k0', { a: 1, b: undefined }], ['k1', { a: 2 }]]);
  flush();
  assert.equal(th.patches.length, beforeNoop);
  // Out-of-range dirty indices are safely ignored
  setPacked({ rows: [['k0', { a: 1, b: undefined }], ['k1', { a: 2 }]], dirty: [99] });
  flush();
  assert.equal(th.patches.length, beforeNoop);
  pageDefinition.onUnload.call(th.instance);

  // P2: projectColumns with default/zero numeric textMask supports >31 columns without throwing
  const wideRow = () => {
    const out = new Array(33).fill(0);
    out[0] = false;
    out[32] = false;
    return out;
  };
  const projDefault = projectColumns([], null, [{ a: false }], wideRow, 33);
  assert.equal(projDefault.columns[0][0], false);
  assert.equal(projDefault.columns[32][0], false);
  const projZero = projectColumns([], null, [{ a: false }], wideRow, 33, 0);
  assert.equal(projZero.columns[0][0], false);
  assert.equal(projZero.columns[32][0], false);

  // P3: defineComponent validates and deep-copies options.options against unsafe keys and caller mutation
  assert.throws(() => defineComponent({ options: null, setup() {} }), /Component options must be a plain object/);
  assert.throws(() => defineComponent({ options: [], setup() {} }), /Component options must be a plain object/);
  assert.throws(
    () => defineComponent({ options: JSON.parse('{"__proto__":{"multipleSlots":true}}'), setup() {} }),
    /Unsafe component option key/,
  );
  assert.throws(
    () => defineComponent({ options: { nested: JSON.parse('{"constructor":1}') }, setup() {} }),
    /Unsafe component option key/,
  );
  const rawOptions = { multipleSlots: true, nested: { mode: 'isolated' } };
  defineComponent({ options: rawOptions, setup() {} });
  rawOptions.multipleSlots = false;
  rawOptions.nested.mode = 'mutated';
  assert.deepEqual(componentDefinition.options, { multipleSlots: true, nested: { mode: 'isolated' } });
});
