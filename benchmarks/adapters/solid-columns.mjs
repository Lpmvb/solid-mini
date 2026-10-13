import { definePage, createSignal } from '../../src/index.ts';

// Alternative view representation: unchanged row metadata + numeric columns.
// Changes the data/template contract; benchmark reconstructs canonical rows.
export function registerPage() {
  definePage(() => {
    const [meta, setMeta] = createSignal([]); const [amounts, setAmounts] = createSignal([]);
    const [meta2, setMeta2] = createSignal([]); const [amounts2, setAmounts2] = createSignal([]);
    const [show2, setShow2] = createSignal(false);
    return { data: { listDataMeta: meta, listDataAmounts: amounts,
      listData2Meta: meta2, listData2Amounts: amounts2, show2 }, methods: {
      resetBenchmark(value) {
        const split = rows => [rows.map(({ amount, ...row }) => row), rows.map(row => row.amount)];
        const [m,a] = split(value.listData); const [m2,a2] = split(value.listData2);
        setMeta(m); setAmounts(a); setMeta2(m2); setAmounts2(a2); setShow2(value.show2);
      },
      applyBenchmark(operation) {
        if (operation.type === 'one') setAmounts(previous => { const next = previous.slice(); if (next.length) next[0]++; return next; });
        else if (operation.type === 'all') setAmounts(previous => previous.map(value => value + 1));
        else if (operation.type === 'tab') setShow2(value => !value);
        else throw new Error('Fixed-size column view experiment only');
      },
    } };
  });
}
