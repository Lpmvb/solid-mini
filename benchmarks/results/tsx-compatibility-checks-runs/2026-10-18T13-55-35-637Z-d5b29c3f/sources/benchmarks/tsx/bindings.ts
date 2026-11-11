import { createList, definePage } from 'solid-mini';
declare const __bench: { count: number; update(value: number): void };
definePage(() => {
  const rows = createList(Array.from({ length: __bench.count }, (_, id) => ({ id, value: id })),
    { key: 'id', fields: ['value'] });
  __bench.update = value => rows.update(Math.floor(__bench.count / 2), { value });
  return { lists: { rows } };
});
