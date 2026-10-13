export function registerPage() {
  Page({ data: { listDataMeta: [], listDataAmounts: [], listData2Meta: [], listData2Amounts: [], show2: false },
    resetBenchmark(value) {
      const split = rows => [rows.map(({ amount, ...row }) => row), rows.map(row => row.amount)];
      const [m,a] = split(value.listData); const [m2,a2] = split(value.listData2);
      this.setData({ listDataMeta: m, listDataAmounts: a, listData2Meta: m2, listData2Amounts: a2, show2: value.show2 });
    },
    applyBenchmark(operation) {
      if (operation.type === 'tab') { this.setData({ show2: !this.data.show2 }); return; }
      if (operation.type === 'one') { if (this.data.listDataAmounts.length) this.data.listDataAmounts[0]++; }
      else if (operation.type === 'all') this.data.listDataAmounts.forEach((value, i, list) => { list[i] = value + 1; });
      else throw new Error('Fixed-size native column view only');
      this.setData({ listDataAmounts: this.data.listDataAmounts });
    },
  });
}
