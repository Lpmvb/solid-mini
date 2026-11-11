import { coupons } from './workloads.mjs';

// One fixture builder per case, shared by both arms. Payloads are built once
// per process, outside timing, and every write hands the runtime a different
// object so the assignment is a real change.
export const encodingCases = [
  { id: 'scalar-held-100', writes: 100, hold: true },
  { id: 'rows1000-held-20', writes: 20, hold: true },
  { id: 'rows5000-held-20', writes: 20, hold: true },
  { id: 'nested2000-held-10', writes: 10, hold: true },
  { id: 'rows5000-steady-20', writes: 20, hold: false },
  { id: 'rows5000-held-1', writes: 1, hold: true },
];

export function encodingRows(ning, revision = 0) {
  return coupons(ning).map((row, index) => ({ ...row, revision, index }));
}

// Long static text plus one nested record per row, so a single write is a large
// JSON document rather than a wide-but-flat one.
export function encodingNestedRows(n, revision = 0) {
  return coupons(n).map((row, index) => ({
    id: row.id, revision, index,
    note: `${row.city}-${index}`.padEnd(256, 'x'),
    detail: { city: row.city, amount: row.amount, tags: [row.type, row.valid ? 'valid' : 'invalid'] },
  }));
}

export function encodingPayload(caseId, revision) {
  switch (caseId) {
    case 'scalar-held-100': return `scalar-${revision}-${'x'.repeat(64)}`;
    case 'rows1000-held-20': return { kind: 'encoding-fixture', revision, rows: encodingRows(1000, revision) };
    case 'rows5000-held-20':
    case 'rows5000-steady-20':
    case 'rows5000-held-1': return { kind: 'encoding-fixture', revision, rows: encodingRows(5000, revision) };
    case 'nested2000-held-10': return { kind: 'encoding-fixture', revision, rows: encodingNestedRows(2000, revision) };
    default: throw new TypeError(`Unknown encoding case ${caseId}`);
  }
}

export function encodingPayloads(caseId, writes) {
  return Array.from({ length: writes }, (_, index) => encodingPayload(caseId, index + 1));
}

