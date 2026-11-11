import { createSignal, For } from 'solid-js';
import { useInstance } from 'solid-mini';
export default function List() {
  const [rows, setRows] = createSignal<{ id: number; title: string }[]>([]);
  let round = 0;
  const host = useInstance();
  getApp().api = {
    create: (n: number) => setRows(Array.from({ length: n }, (_, id) => ({ id, title: `task-${round}-${id}` }))),
    update: () => { round++; setRows(rows().map(row => ({ ...row, title: `task-${round}-${row.id}` }))); },
    clear: () => setRows([]),
    verify: () => new Promise((resolve, reject) => wx.createSelectorQuery().in(host).selectAll('.row').fields({ dataset: true }, (items: any) => {
      if (items.length !== rows().length || items.some((item: any, i: number) => item.dataset.title !== rows()[i].title)) return reject(Error('Native keyed TSX row mismatch'));
      resolve({ count: items.length, first: items[0]?.dataset.title, last: items.at(-1)?.dataset.title });
    }).exec()),
  };
  return <view><text>TSX task list</text><For each={rows()} keyed={row => row.id}>{row =>
    <view class="row" data-title={row().title}><text>{row().title}</text></view>
  }</For></view>;
}
