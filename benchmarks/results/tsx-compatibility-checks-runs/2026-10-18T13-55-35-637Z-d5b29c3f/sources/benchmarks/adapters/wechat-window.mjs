import { createWindowComparison } from './window-comparison.mjs';

export function registerWindowPage(arm) {
  const states = new WeakMap();
  Page({
    data: {},
    onLoad() { states.set(this, {}); },
    windowInstall(rows) {
      const state = states.get(this);
      if (!state) return;
      state.controller?.dispose();
      state.controller = createWindowComparison(arm, this, rows, 30);
    },
    windowAct(operation) {
      const controller = states.get(this)?.controller;
      if (!controller) return false;
      switch (operation.type) {
        case 'update': return controller.update(operation.key, operation.patch);
        case 'range': return controller.setWindow(operation.start);
        case 'rapid': for (const start of operation.starts) controller.setWindow(start); return;
        case 'visible': return controller.setVisible(operation.visible);
        case 'move': return controller.move(operation.key, operation.to);
        case 'remove': return controller.remove(operation.key);
        case 'append': return controller.append(...operation.rows);
        case 'clear': return controller.clear();
        default: throw new TypeError(`Unknown window operation ${operation.type}`);
      }
    },
    windowModel() { return states.get(this)?.controller?.rows() ?? []; },
    windowStats() { return states.get(this)?.controller?.stats() ?? null; },
    onUnload() { states.get(this)?.controller?.dispose(); states.delete(this); },
  });
}
