Component({
  properties: { rows: Array, visible: Boolean, mirrored: Boolean },
  methods: {
    async listSurfaceWitness() {
      const nodes = await new Promise(resolve => this.createSelectorQuery()
        .selectAll('.panel-row').fields({ dataset: true, size: true })
        .selectAll('.mirror-row').fields({ dataset: true, size: true })
        .selectAll('.panel-high').fields({ dataset: true, size: true })
        .selectAll('.panel-low').fields({ dataset: true, size: true })
        .exec(resolve));
      return { data: this.data, nodes };
    },
  },
});
