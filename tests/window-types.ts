import { bindVirtualWindow, createSignal, createWindowList, VirtualFor, visibleRange } from '../src/index.js';

const host = { setData(_patch: Record<string, unknown>, _done?: () => void) {} };
const list = createWindowList(host, {
  rows: [{ id: 1, amount: 2 }],
  key: 'id',
  fields: ['amount'],
  size: 10,
}, { start: 0, visible: true, itemHeight: 40 });
list.update(1, { amount: 3 });
list.view();
const range: ReturnType<typeof visibleRange> = visibleRange(10, 0, 40, 200, 2);
void range;
const [scroll] = createSignal(0);
bindVirtualWindow(() => [{ id: 1, amount: 1 }], () => null, scroll,
  { itemHeight: 40, viewport: 200 }, row => [row.id, row.amount]);

// @ts-expect-error fields must be strings
createWindowList(host, { rows: [], fields: [1] });
// @ts-expect-error host must provide setData
createWindowList({}, { rows: [], fields: ['amount'] });
// @ts-expect-error rows and fields are required
createWindowList(host, {});
// @ts-expect-error VirtualFor is compiled to WXML and takes no arguments
VirtualFor(1);
// @ts-expect-error item height is a number
bindVirtualWindow(() => [], () => null, scroll, { itemHeight: '40', viewport: 200 }, row => [row]);
