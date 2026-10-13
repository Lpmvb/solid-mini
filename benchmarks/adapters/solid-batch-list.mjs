import { createBatchList } from '../experimental/batch-list.mjs';

const fields = ['type', 'city', 'limit', 'amount', 'valid', 'date'];

export function registerPage(strategy = 'sparse', costs) {
  if (!['sparse', 'whole', 'estimate'].includes(strategy)) throw new TypeError('Invalid benchmark strategy');
  const models = new WeakMap();
  Page({
    data: { listData: [] },
    onLoad() { models.set(this, { active: true, generation: 0 }); },
    resetBenchmark(value) {
      const model = models.get(this);
      model.list?.dispose();
      model.list = undefined;
      const generation = ++model.generation;
      // Mount and acknowledge the complete view before seeding the prototype's ack.
      this.setData(value, () => {
        if (!model.active || model.generation !== generation) return;
        model.keys = value.listData.map(row => row.id);
        model.list = createBatchList(this, { rows: value.listData, key: 'id', fields }, {
          ...(strategy === 'estimate' ? { costs } : { decide: () => strategy }),
        });
      });
    },
    applyBenchmark(operation) {
      const model = models.get(this);
      if (!model?.active) return;
      if (!model.list) throw new Error('Initial view callback has not completed');
      if (operation.type !== 'dense') throw new Error(`Unknown operation: ${operation.type}`);
      // Keys are cached at reset; sparse writes never read/project the whole table.
      model.list.batch(model.keys.slice(0, operation.count).map(key => ({
        key, patch: row => ({ amount: row.amount + 1 }),
      })));
    },
    projectionStats() { return models.get(this)?.list?.stats(); },
    onUnload() {
      const model = models.get(this);
      if (!model) return;
      model.active = false;
      model.generation++;
      model.list?.dispose();
      models.delete(this);
    },
  });
}
