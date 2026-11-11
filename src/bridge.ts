import { onSettled, runWithOwner } from '@solidjs/signals';
import type { MiniInstance } from './runtime.js';

export interface Frame {
  patch: Record<string, unknown>;
  acknowledge(): void;
  failed(): void;
}
export interface Channel {
  prepare(): Frame | undefined;
  /** New row effects may still be joining the current Solid continuation. */
  waiting?(): boolean;
}
export type Bridge = ReturnType<typeof createBridge>;

interface SettledCommit {
  host: MiniInstance;
  run(): void;
  failed(error: unknown): void;
}
const commits = new Set<SettledCommit>();
let commitScheduled = false;

function enqueue(commit: SettledCommit) {
  commits.add(commit);
  if (commitScheduled) return;
  commitScheduled = true;
  runWithOwner(null, () => onSettled(() => {
    commitScheduled = false;
    const ready = [...commits];
    commits.clear();
    const pages = new Map<unknown, SettledCommit[]>();
    for (const item of ready) {
      const host = item.host;
      const page = typeof host.groupSetData === 'function' && typeof host.getPageId === 'function'
        ? host.getPageId() : undefined;
      const key = page ?? host;
      const group = pages.get(key) ?? [];
      group.push(item);
      pages.set(key, group);
    }
    for (const group of pages.values()) {
      const host = group[0]!.host;
      const run = () => { for (const item of group) item.run(); };
      if (group.length === 1 || typeof host.groupSetData !== 'function') { run(); continue; }
      // Only already-settled native writes share a drawing boundary. Solid's
      // transaction timing and each bridge's acknowledgement remain separate.
      let entered = false;
      try { host.groupSetData(() => { entered = true; run(); }); }
      catch (error) {
        if (entered) throw error;
        for (const item of group) item.failed(error);
      }
    }
  }));
}

/** Ordinary bindings and lists share one native request and one settle boundary. */
export function createBridge(host: MiniInstance, report: (error: unknown) => void) {
  let active = true;
  let busy: object | undefined;
  let scheduled = false;
  let initializing = false;
  let pending = new Set<Channel>();
  const commit: SettledCommit = {
    host,
    run() { scheduled = false; drain(); },
    failed(error) { scheduled = false; report(error); },
  };
  function drain(): void {
    if (!active || initializing || busy || scheduled || !pending.size) return;
    if ([...pending].some(channel => channel.waiting?.())) {
      schedule();
      return;
    }
    const candidates = pending;
    pending = new Set();
    const sent = new Map<Channel, Frame>();
    const patch: Record<string, unknown> = Object.create(null);
    for (const channel of candidates) {
      const frame = channel.prepare();
      if (frame) {
        sent.set(channel, frame);
        Object.assign(patch, frame.patch);
      }
    }
    if (!sent.size) return;
    const request = busy = {};
    let completed = false;
    try {
      host.setData(patch, () => {
        if (!active || completed) return;
        completed = true;
        for (const frame of sent.values()) frame.acknowledge();
        if (busy === request) busy = undefined;
        drain();
      });
    } catch (error) {
      if (!completed) {
        completed = true;
        if (busy === request) busy = undefined;
        for (const [channel, frame] of sent) {
          frame.failed();
          pending.add(channel);
        }
      }
      // Retry only when another update arrives; never spin on native failure.
      report(error);
    }
  }
  function schedule() {
    if (initializing || scheduled) return;
    scheduled = true;
    enqueue(commit);
  }
  return {
    initialize(connect: () => void) {
      if (!active) return;
      initializing = true;
      try { connect(); }
      finally { initializing = false; }
      drain();
    },
    submit(channel: Channel) {
      if (!active) return;
      pending.add(channel);
      schedule();
    },
    stop() { active = false; pending.clear(); commits.delete(commit); },
  };
}
