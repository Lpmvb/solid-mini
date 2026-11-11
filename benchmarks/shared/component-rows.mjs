// Row-props contract shared by the AppService page driver and the node-side
// checker. This module must stay free of node built-ins: every page that uses
// it is bundled for the WeChat AppService by esbuild with platform 'neutral',
// so a reachable `node:assert` import would break the sealed project build.

/** One row component's properties, as the page publishes them in
 *  `componentRows`. `props` selects how the page hands the hot field over:
 *  `hot` passes a nested object, `scalar` passes a number in its own property,
 *  and flat rows pass the whole business row. */
export function rowProps(shape, props, row) {
  if (shape === 'flat') return { id: row.id, row };
  const meta = { ...row }; delete meta.amount;
  if (props === 'hot') return { id: row.id, meta, hot: { id: row.id, amount: row.amount } };
  return { id: row.id, meta, amount: row.amount };
}

/** The props array the page holds. The whole array is page state: a
 *  non-windowed page keeps one entry per row even while the list is hidden,
 *  because hiding only removes WXML nodes. A windowed page deliberately holds
 *  only its visible slice and drops it while hidden. */
export function rowsOf(arm, rows, start = 0, visible = true) {
  const at = Math.min(start, Math.max(0, rows.length - 30));
  const slice = arm.window ? (visible ? rows.slice(at, at + 30) : []) : rows;
  return slice.map(row => rowProps(arm.shape, arm.props, row));
}

/** The props path one row update must publish next to the page's own column. */
export function propPath(shape, props, index, field) {
  if (shape === 'flat') return `componentRows[${index}].row.${field}`;
  if (props === 'hot' && field === 'amount') return `componentRows[${index}].hot.amount`;
  if (props === 'scalar' && field === 'amount') return `componentRows[${index}].amount`;
  return `componentRows[${index}].meta.${field}`;
}

/** Rebuilds the business rows from the props payload alone. */
export function rowsFromProps(shape, props, items) {
  return items.map(item => {
    if (shape === 'flat') return { ...item.row };
    return { ...item.meta, amount: props === 'hot' ? item.hot.amount : item.amount };
  });
}
