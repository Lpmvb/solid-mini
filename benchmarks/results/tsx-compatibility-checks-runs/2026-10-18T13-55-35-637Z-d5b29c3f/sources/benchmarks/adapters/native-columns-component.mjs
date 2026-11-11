export function registerComponent() {
  Component({ properties: { info: Object, amount: Number }, data: { selected: false },
    methods: { toggleSelect() { if (this.data.info.valid) this.setData({ selected: !this.data.selected }); } } });
}
