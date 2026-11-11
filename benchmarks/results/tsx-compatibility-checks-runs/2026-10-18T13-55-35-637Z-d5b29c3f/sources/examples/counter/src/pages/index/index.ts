import { definePage, createSignal, createMemo, createList, onShow } from 'solid-mini';

definePage(query => {
  const parsed = Number(query.start ?? 0);
  const [count, setCount] = createSignal(Number.isFinite(parsed) ? parsed : 0);
  const double = createMemo(() => count() * 2);
  const [step, setStep] = createSignal(1);
  const [visits, setVisits] = createSignal(0);
  const todos = createList([{ id: 1, text: '用 Solid 2 写逻辑', done: false }], {
    key: 'id', fields: ['text', 'done'],
  });
  let nextId = 2;
  onShow(() => { setVisits(n => n + 1); });

  return {
    data: { count, double, step, visits },
    lists: { items: todos },
    methods: {
      increment() { setCount(n => n + 1); },
      reset() { setCount(0); },
      changeStep() { setStep(n => n === 1 ? 2 : 1); },
      addTodo() {
        const id = nextId++;
        todos.append({ id, text: `任务 ${id}`, done: false });
      },
      toggleTodo(event: { currentTarget: { dataset: { id: number | string } } }) {
        const id = Number(event.currentTarget.dataset.id);
        todos.update(id, todo => ({ done: !todo.done }));
      },
    },
  };
});
