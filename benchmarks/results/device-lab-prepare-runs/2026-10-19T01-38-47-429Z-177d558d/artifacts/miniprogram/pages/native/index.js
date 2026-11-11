Page({
  data: { rows: [] },
  onLoad() {
    let round = 0;
    getApp().api = {
      create: n => this.setData({ rows: Array.from({ length: n }, (_, id) => ({ id, title: `task-${round}-${id}` })) }),
      update: () => { round++; this.setData({ rows: this.data.rows.map(row => ({ ...row, title: `task-${round}-${row.id}` })) }); },
      clear: () => this.setData({ rows: [] }),
      verify: () => new Promise((resolve, reject) => this.createSelectorQuery().selectAll('.row').fields({ dataset: true }, items => {
        if (items.length !== this.data.rows.length || items.some((item, i) => item.dataset.title !== this.data.rows[i].title)) return reject(Error('Native row mismatch'));
        resolve({ count: items.length, first: items[0]?.dataset.title, last: items.at(-1)?.dataset.title });
      }).exec()),
    };
  },
});
