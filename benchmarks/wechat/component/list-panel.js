import { bindList, createList, createSignal, defineComponent, onAttached, onCleanup,
  onDetached, useInstance } from '../../../src/index.ts';

const fields = { key: 'id', fields: ['amount', 'city'] };
defineComponent({
  setup() {
    const host = useInstance();
    const stats = getApp().__listLifecycle;
    const items = createList([], fields);
    const mirror = bindList(items.rows, fields);
    const [visible, setVisible] = createSignal(true);
    const [mirrored, setMirrored] = createSignal(false);
    const [title, setTitle] = createSignal('initial');
    const trace = host.__listTrace = { patches: [], pending: 0, peak: 0, callbacks: 0 };
    const native = host.setData;
    let active = true;
    host.setData = function(patch, done) {
      stats.writes++;
      trace.patches.push(JSON.stringify(patch));
      trace.pending++;
      trace.peak = Math.max(trace.peak, trace.pending);
      let completed = false;
      return native.call(this, patch, () => {
        if (completed || !active) return;
        completed = true;
        trace.pending--;
        trace.callbacks++;
        done?.();
      });
    };
    onAttached(() => { stats.attached++; });
    onDetached(() => { stats.detached++; });
    onCleanup(() => { active = false; stats.cleanup++; host.setData = native; });
    return {
      data: { visible, mirrored, title }, lists: { items, mirror },
      methods: {
        listOperate(operation) {
          if (operation.type === 'install') items.replace(operation.rows);
          else if (operation.type === 'update') items.update(operation.key, operation.patch);
          else if (operation.type === 'move') {
            const rows = items.rows().map(row => ({ ...row }));
            const index = rows.findIndex(row => row.id === operation.key);
            rows.splice(operation.to, 0, rows.splice(index, 1)[0]);
            items.replace(rows);
          } else if (operation.type === 'remove') items.remove(operation.key);
          else if (operation.type === 'append') items.append(...operation.rows);
          else if (operation.type === 'clear') items.replace([]);
          else if (operation.type === 'visible') setVisible(operation.visible);
          else if (operation.type === 'mirror') setMirrored(operation.mirrored);
          else if (operation.type === 'mixed') {
            items.update(operation.key, operation.patch);
            setTitle(operation.title);
          } else throw new Error('Unknown list panel operation');
        },
        async listWitness() {
          // Let Solid settle, then wait for this component's native callbacks.
          const started = Date.now();
          while (Date.now() - started < 45000) {
            await new Promise(resolve => setTimeout(resolve, 10));
            if (trace.pending) continue;
            const nodes = await new Promise(resolve => host.createSelectorQuery()
              .selectAll('.panel-row').fields({ dataset: true, size: true })
              .selectAll('.mirror-row').fields({ dataset: true, size: true })
              .selectAll('.panel-high').fields({ dataset: true, size: true })
              .selectAll('.panel-low').fields({ dataset: true, size: true })
              .exec(resolve));
            if (!trace.pending) return { data: host.data, model: items.rows(), nodes,
              trace, lifecycle: stats };
          }
          throw new Error('List panel native callback barrier timed out');
        },
      },
    };
  },
});
