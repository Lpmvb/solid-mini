import { coupons } from '../shared/workloads.mjs';

export function registerStartupPage(arm, defaultRows) {
  Page({ data: { listData: [] }, onLoad(query) {
    this.setData({ listData: coupons(Number(query.rows ?? defaultRows)) });
  } });
}
