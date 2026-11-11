import assert from 'node:assert/strict';
import ts from 'typescript-compiler';

export function upstreamTestNames(source) {
  const file = ts.createSourceFile('tests.mjs', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const names = [];
  for (const statement of file.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) continue;
    const call = statement.expression;
    if (!ts.isIdentifier(call.expression) || call.expression.text !== 'test') continue;
    assert(ts.isStringLiteral(call.arguments[0]), 'Upstream audit requires static test names');
    names.push(call.arguments[0].text);
  }
  assert(names.length > 0, 'No upstream tests found');
  return names;
}

export function assertUpstreamTestLog(text, names) {
  assert.equal(new Set(names).size, names.length, 'Duplicate upstream test names');
  const lines = text.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/);
  for (const [key, expected] of Object.entries({ tests: names.length, pass: names.length,
    fail: 0, cancelled: 0, skipped: 0, todo: 0 })) {
    const values = lines.map(line => /^(?:# |\u2139 )?(\w+) (\d+)$/.exec(line))
      .filter(match => match?.[1] === key).map(match => Number(match[2]));
    assert.deepEqual(values, [expected], `Invalid upstream ${key} summary`);
  }
  for (const name of names) {
    const matches = lines.filter(line => line.startsWith('\u2714 ' + name + ' (')
      || /^ok \d+ - /.test(line) && line.replace(/^ok \d+ - /, '') === name);
    assert.equal(matches.length, 1, `Missing or duplicate upstream test: ${name}`);
  }
}
