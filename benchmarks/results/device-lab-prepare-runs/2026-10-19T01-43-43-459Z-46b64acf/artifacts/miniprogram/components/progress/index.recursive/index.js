Component({
  options: { virtualHost: true, styleIsolation: 'shared' },
  properties: { node: { type: Object, value: null }, native: { type: Object, value: null } },
  methods: {
    __sm_event(event) { this.triggerEvent('smrelay', event); },
    __sm_relay(event) { this.triggerEvent('smrelay', event.detail); }
  }
});
