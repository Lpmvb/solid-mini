import { definePage, defineComponent, createStore, createSignal } from '../../src/index.ts';
import { buildData } from './vendor/native-benchmark/src/data.js';

export function registerPage() {
  definePage(() => {
    const [state, set] = createStore({ listData: [], listData2: [], show2: false });
    return { data: { listData: () => state.listData, listData2: () => state.listData2, show2: () => state.show2 }, methods: {
      add() { set(s => { s.listData = s.listData.concat(buildData(100)); }); },
      addLot() { set(s => { s.listData = s.listData.concat(buildData(1000)); }); },
      add2Lot() { set(s => { s.listData2 = s.listData2.concat(buildData(1000, true)); }); },
      add2Lot2() { set(s => { s.listData2 = s.listData2.concat(buildData(5000, true)); }); },
      deleteAll() { set(s => { s.listData = []; }); },
      deleteOne() { set(s => { s.listData.shift(); }); },
      update() { set(s => { if (s.listData[0]) s.listData[0].amount++; }); },
      updateAll() { set(s => { s.listData.forEach(row => row.amount++); }); },
      toggleList() { set(s => { s.show2 = !s.show2; }); },
      reLaunch() { wx.reLaunch({ url: '/pages/solid/index' }); },
      reLaunch2() { wx.reLaunch({ url: '/pages/solid-static/index' }); },
    } };
  }, { onError(error) { throw error; } });
}

export function registerComponent() {
  defineComponent({ properties: { info: Object }, setup(props) {
    const [selected, setSelected] = createSignal(false);
    return { data: { selected }, methods: {
      toggleSelect() { if (props.info.valid) setSelected(value => !value); },
    } };
  } });
}
