import assert from 'node:assert/strict';
import ts from 'typescript-compiler';

export function inspectorListenerSites(route, code) {
  const file = ts.createSourceFile('jsdebug.js', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS), arrows = new Map();
  function visit(node) {
    if (ts.isArrowFunction(node)) arrows.set(node.getStart(file), node);
    ts.forEachChild(node, visit);
  }
  visit(file);
  assert.equal(route.registrations.length, 6);
  return route.registrations.map((record, callbackIndex) => {
    const node = arrows.get(record.callbackOffset); assert(node); assert.equal(node.getText(file), record.callbackSource);
    assert(ts.isBlock(node.body)); assert(node.body.statements.length);
    const parameter = node.parameters[0].name;
    let commandExpression;
    if (ts.isIdentifier(parameter)) commandExpression = parameter.text + '.command';
    else {
      assert(ts.isObjectBindingPattern(parameter));
      const binding = parameter.elements.find(e => (e.propertyName ?? e.name).getText(file) === 'command');
      assert(binding && ts.isIdentifier(binding.name)); commandExpression = binding.name.text;
    }
    const guards = {};
    function guard(node) {
      if (ts.isPropertyAccessExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'EPageframeCMD')
        guards[node.name.text] = node.getText(file);
      ts.forEachChild(node, guard);
    }
    guard(node.body);
    const start = node.body.statements[0].getStart(file), end = node.body.end;
    const point = offset => { const p = file.getLineAndCharacterOfPosition(offset); return { lineNumber: p.line, columnNumber: p.character }; };
    let tableExpression = null;
    if (callbackIndex === 0) {
      const statement = node.body.statements[0]; assert(ts.isVariableStatement(statement));
      const lookup = statement.declarationList.declarations[0].initializer;
      assert(ts.isElementAccessExpression(lookup) && ts.isIdentifier(lookup.expression));
      tableExpression = lookup.expression.text;
    }
    return { callbackIndex, callbackOffset: record.callbackOffset, callbackSource: record.callbackSource,
      location: point(start), end: point(end), commandExpression, guards, tableExpression };
  });
}
