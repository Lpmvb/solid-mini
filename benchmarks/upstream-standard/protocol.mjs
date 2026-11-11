// The README's sequential histories are part of the workload, not independent resets.
const small = () => [...Array.from({ length: 10 }, (_, i) => ({ method: 'add', label: `add-${(i + 1) * 100}` })),
  ...['deleteAll', 'addLot', 'update', 'updateAll', 'deleteOne'].map(method => ({ method, label: method }))];
const large = () => Array.from({ length: 5 }, (_, i) => ({ method: 'addLot', label: `add-${(i + 1) * 1000}` }));
export const arms = ['native', 'vue', 'solid'];
export const rounds = 3;
export const seed = 0x517cc1b7;
export const cases = [
  { id: 'small', steps: small() },
  { id: 'small-background', steps: [{ method: 'add2Lot', label: 'background-1000' }, ...small()] },
  { id: 'large', steps: large() },
  { id: 'large-background', steps: [{ method: 'add2Lot2', label: 'background-5000' }, ...large()] },
  { id: 'tab', steps: [{ method: 'add2Lot', label: 'background-1000' }, { method: 'toggleList', label: 'switch-invalid' }] },
  ...[100, 1000].map(n => ({ id: `select-${n}`, setup: n === 100 ? 'add' : 'addLot',
    steps: [{ method: 'toggleSelect', label: `select-${n}`, component: true }] })),
];

export function oracle() {
  let randomState = seed, id = 0;
  const state = { listData: [], listData2: [], show2: false, selected: [] };
  const random = max => {
    randomState ^= randomState << 13; randomState ^= randomState >>> 17; randomState ^= randomState << 5;
    return Math.round((randomState >>> 0) / 4294967296 * 1000) % max;
  };
  const build = (count, invalid = false) => Array.from({ length: count }, () => ({ id: ++id,
    type: ['快车', '专车', '出租车', '拼车', '豪华车'][random(5)],
    city: ['北京', '上海', '广州', '深圳', '成都', '南京', '西安', '昆明'][random(8)],
    limit: ['早高峰', '晚高峰', '平峰'][random(3)], amount: random(30) + 1,
    valid: !invalid, date: `2020-${random(13)}-${random(31)}` }));
  return { state, apply(method) {
    if (method === 'add') state.listData = state.listData.concat(build(100));
    else if (method === 'addLot') state.listData = state.listData.concat(build(1000));
    else if (method === 'add2Lot') state.listData2 = state.listData2.concat(build(1000, true));
    else if (method === 'add2Lot2') state.listData2 = state.listData2.concat(build(5000, true));
    else if (method === 'deleteAll') state.listData = [];
    else if (method === 'deleteOne') state.listData.shift();
    else if (method === 'update') { if (state.listData[0]) state.listData[0].amount++; }
    else if (method === 'updateAll') state.listData.forEach(row => row.amount++);
    else if (method === 'toggleList') state.show2 = !state.show2;
    else if (method === 'toggleSelect') {
      const row = (state.show2 ? state.listData2 : state.listData)[0];
      if (row?.valid) state.selected = state.selected.includes(row.id) ? [] : [row.id];
    } else throw new Error(`Unknown upstream action: ${method}`);
    return state;
  } };
}

export function means(samples) {
  const groups = new Map();
  for (const sample of samples) {
    const key = `${sample.arm}/${sample.case}/${sample.step}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(sample);
  }
  return [...groups.values()].map(group => {
    if (group.length !== rounds || new Set(group.map(s => s.round)).size !== rounds)
      throw new Error('Each cell requires all three distinct rounds');
    const average = field => group.every(s => Number.isFinite(s[field]))
      ? group.reduce((total, s) => total + s[field], 0) / rounds : null;
    return { arm: group[0].arm, case: group[0].case, step: group[0].step, n: rounds,
      totalTime: average('totalTime'), setTime: average('setTime'), calls: average('calls'), bytes: average('bytes'),
      noSubmission: group.every(s => s.calls === 0) };
  });
}
