import assert from 'node:assert/strict';

// Replay only the documented top-level, slot and metadata paths, not model methods.
export function applyColumnPatch(view, patch) {
  for (const [path, value] of Object.entries(patch)) {
    if (path === 'listData' || path === 'listDataAmount') {
      assert(Array.isArray(value), `Expected array at ${path}`);
      view[path] = value;
      continue;
    }
    const match = /^(listData|listDataAmount)\[(0|[1-9]\d*)\](?:\.(id|type|city|limit|amount|valid|date))?$/.exec(path);
    assert(match, `Unknown column view path ${path}`);
    const [, property, indexText, field] = match;
    const index = Number(indexText);
    assert(Array.isArray(view[property]) && index < view[property].length, `Missing slot ${path}`);
    if (property === 'listData') {
      assert(field && view[property][index] && typeof view[property][index] === 'object', `Missing metadata ${path}`);
      view[property][index][field] = value;
    } else {
      assert.equal(field, undefined, `Unexpected field on column ${path}`);
      view[property][index] = value;
    }
  }
}

export function canonicalColumnView(view, split) {
  assert(Array.isArray(view.listData), 'Missing metadata rows');
  if (!split) return view.listData;
  assert(Array.isArray(view.listDataAmount), 'Missing amount column');
  assert.equal(view.listData.length, view.listDataAmount.length, 'Column length does not match metadata');
  const keys = new Set();
  return view.listData.map((row, index) => {
    assert(!Object.hasOwn(row, 'amount'), 'Hot field duplicated in metadata');
    assert(!keys.has(row.id), 'Duplicate metadata key');
    keys.add(row.id);
    return { ...row, amount: view.listDataAmount[index] };
  });
}
