export function random(max) {
  return Math.round(__random() * 1000) % max;
}

let id = 0;

export function buildData(count = 1000, invalid) {
  const types = ['快车', '专车', '出租车', '拼车', '豪华车'];
  const cities = [
    '北京',
    '上海',
    '广州',
    '深圳',
    '成都',
    '南京',
    '西安',
    '昆明',
  ];
  const limits = ['早高峰', '晚高峰', '平峰'];
  const data = [];
  for (let i = 0; i < count; i++) {
    data.push({
      id: ++getApp().__standard.dataId,
      type: types[random(types.length)],
      city: cities[random(cities.length)],
      limit: limits[random(limits.length)],
      amount: random(30) + 1,
      valid: !invalid,
      date: `2020-${random(13)}-${random(31)}`,
    });
  }
  return data;
}

function __random(){const c=getApp().__standard; let s=c.randomState; s^=s<<13; s^=s>>>17; s^=s<<5; c.randomState=s; return (s>>>0)/4294967296;}
