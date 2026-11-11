import { installColumnPage } from './wechat-column-driver.mjs';

// Separate templates/driver keep event assertions out of the timing matrix.
export function installColumnUiPage(register, arm) {
  installColumnPage(() => {
    const originalPage = Page;
    Page = definition => {
      const load = definition.onLoad;
      definition.onLoad = function(...args) {
        this.__columnEvents = [];
        load?.apply(this, args);
      };
      definition.columnTap = function(event) {
        const key = event.currentTarget.dataset.id;
        const accepted = this.tapBenchmark(key);
        this.__columnEvents.push({ key, accepted, dataset: { ...event.currentTarget.dataset },
          type: event.type, at: this.__column.now() });
      };
      definition.columnUiArm = function() {
        this.__columnEvents = [];
        Object.assign(this.__column, { calls: 0, bytes: 0, peak: 0, lastCallback: 0, patches: [] });
      };
      definition.columnUiSnapshot = async function() {
        await this.columnSettle();
        const snapshot = await this.columnSnapshot();
        const branches = await new Promise(resolve => this.createSelectorQuery()
          .selectAll('.columns-high').fields({ dataset: true, size: true })
          .selectAll('.columns-low').fields({ dataset: true, size: true })
          .selectAll('.columns-row').boundingClientRect()
          .exec(([high, low, rects]) => resolve({ high, low, rects })));
        const t = this.__column;
        return { ...snapshot, ...branches, events: this.__columnEvents,
          trace: { calls: t.calls, bytes: t.bytes, peak: t.peak, pending: t.pending, patches: t.patches } };
      };
      return originalPage(definition);
    };
    try { register(arm.name); } finally { Page = originalPage; }
  }, arm);
}
