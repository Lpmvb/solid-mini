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

/** Ordinary bindings and lists share one native request and one settle boundary. */
export function createBridge(host: MiniInstance, report: (error: unknown) => void) {
  let active = true;
  let busy: object | undefined;
  let scheduled = false;
  let pending = new Set<Channel>();
  function drain(): void {
    if (!active || busy || scheduled || !pending.size) return;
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
    if (scheduled) return;
    scheduled = true;
    runWithOwner(null, () => onSettled(() => { scheduled = false; drain(); }));
  }
  return {
    submit(channel: Channel) {
      if (!active) return;
      pending.add(channel);
      schedule();
    },
    stop() { active = false; pending.clear(); },
  };
}
