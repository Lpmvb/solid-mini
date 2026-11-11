import { bindList, createList, definePage, type ListState } from '../src/index.js';

interface Coupon { id: number; amount: number; info: { label: string } }
const list: ListState<Coupon, 'id'> = createList<Coupon, 'id'>([], {
  key: 'id', fields: ['amount', 'info'],
});
list.append({ id: 1, amount: 10, info: { label: 'A' } });
list.update(1, row => ({ amount: row.amount + 1 }));
list.replace([]);
bindList(list.rows, { key: 'id', fields: ['amount'] });
definePage(() => ({ lists: { coupons: list } }));
// @ts-expect-error key type is numeric
list.update('1', { amount: 2 });
// @ts-expect-error keys are changed only by replace
list.update(1, { id: 2 });
// @ts-expect-error wrong field value
list.update(1, { amount: '2' });
// @ts-expect-error unknown display field
bindList(list.rows, { key: 'id', fields: ['missing'] });
// @ts-expect-error readonly rows
list.rows().push({ id: 1, amount: 1, info: { label: 'A' } });
// @ts-expect-error nested readonly fields
list.rows()[0].info.label = 'B';
// @ts-expect-error ordinary accessors and declared lists have distinct bindings
definePage(() => ({ data: { coupons: list } }));
