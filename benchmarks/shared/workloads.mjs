// Data shape follows the upstream coupon benchmark; PRNG/IDs are deterministic.
export function coupons(count, invalid = false, offset = 0) {
  const types = ['快车', '专车', '出租车', '拼车', '豪华车'];
  const cities = ['北京', '上海', '广州', '深圳', '成都', '南京', '西安', '昆明'];
  const limits = ['早高峰', '晚高峰', '平峰'];
  let seed = (0x9e3779b9 ^ offset ^ count) >>> 0;
  const random = max => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) % max; };
  return Array.from({ length: count }, (_, i) => ({
    id: offset + i + 1, type: types[random(5)], city: cities[random(8)],
    limit: limits[random(3)], amount: random(30) + 1, valid: !invalid,
    date: `2020-${random(13)}-${random(31)}`,
  }));
}
export function initialState(foreground = 0, background = 0) {
  return { listData: coupons(foreground), listData2: coupons(background, true, 100000), show2: false };
}
// Same operations for draft stores and native plain state; Vue uses refs below.
export function mutate(state, operation) {
  switch (operation.type) {
    case 'append': state.listData = state.listData.concat(coupons(operation.count, false, state.listData.length)); return 'listData';
    case 'one': if (state.listData[0]) state.listData[0].amount++; return 'listData';
    case 'all': state.listData.forEach(item => { item.amount++; }); return 'listData';
    case 'delete': state.listData.shift(); return 'listData';
    case 'clear': state.listData = []; return 'listData';
    case 'tab': state.show2 = !state.show2; return 'show2';
    case 'noop': return null;
    default: throw new Error(`Unknown operation: ${operation.type}`);
  }
}
export const scenarios = [
  { id: 'append100x10', label: '新增 100 × 10 → 1000', foreground: 0, background: 0, operations: Array.from({length: 10}, () => ({type: 'append', count: 100})) },
  { id: 'append100x10-bg1000', label: '新增 100 × 10；后台 1000', foreground: 0, background: 1000, operations: Array.from({length: 10}, () => ({type: 'append', count: 100})) },
  ...[0, 1000].flatMap(background => ['one', 'all', 'delete', 'clear'].map(type => ({
    id: `${type}1000-bg${background}`, label: `${{one:'改单项',all:'改全部',delete:'删一项',clear:'清空'}[type]} 1000；后台 ${background}`,
    foreground: 1000, background, operations: [{ type }],
  }))),
  { id: 'append1000x5', label: '新增 1000 × 5 → 5000', foreground: 0, background: 0, operations: Array.from({length: 5}, () => ({type: 'append', count: 1000})) },
  { id: 'append1000x5-bg5000', label: '新增 1000 × 5；后台 5000', foreground: 0, background: 5000, operations: Array.from({length: 5}, () => ({type: 'append', count: 1000})) },
  { id: 'tab1000', label: '切换列表 1000 / 1000', foreground: 1000, background: 1000, operations: [{type:'tab'}] },
  { id: 'tab5000', label: '切换列表 5000 / 5000', foreground: 5000, background: 5000, operations: [{type:'tab'}] },
  { id: 'noop', label: '无变化：调度与 mock 基线', foreground: 0, background: 0, operations: [{type:'noop'}] },
];
