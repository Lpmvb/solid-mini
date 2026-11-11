import ts from 'typescript-compiler';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Inspect esbuild's final CJS, after it has removed unused source imports.
// An escaping namespace keeps the complete API instead of guessing its keys.
export async function runtimeUsage(javascript, runtimeFile) {
  const source = ts.createSourceFile(javascript, await readFile(javascript, 'utf8'), ts.ScriptTarget.Latest, true);
  const options = { allowJs: true, noResolve: true, noLib: true };
  const host = ts.createCompilerHost(options);
  host.getSourceFile = filename => path.resolve(filename) === path.resolve(javascript) ? source : undefined;
  const checker = ts.createProgram([javascript], options, host).getTypeChecker();
  const aliases = new Set(), declarations = new Set(), names = new Set(['flush']);
  let complete = false;
  const visit = (node, fn) => { fn(node); ts.forEachChild(node, child => visit(child, fn)); };
  visit(source, node => {
    if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || node.expression.text !== 'require'
      || node.arguments.length !== 1 || !ts.isStringLiteral(node.arguments[0])
      || path.resolve(path.dirname(javascript), node.arguments[0].text) !== path.resolve(runtimeFile)) return;
    let top = node;
    while (ts.isCallExpression(top.parent) || ts.isParenthesizedExpression(top.parent)) top = top.parent;
    if (ts.isVariableDeclaration(top.parent) && ts.isIdentifier(top.parent.name)) {
      aliases.add(checker.getSymbolAtLocation(top.parent.name)); declarations.add(top.parent.name);
    } else if (ts.isPropertyAccessExpression(top.parent) && top.parent.expression === top) names.add(top.parent.name.text);
    else if (!ts.isExpressionStatement(top.parent)) complete = true;
  });
  visit(source, node => {
    if (!ts.isIdentifier(node) || !aliases.has(checker.getSymbolAtLocation(node)) || declarations.has(node)) return;
    const parent = node.parent;
    if (ts.isPropertyAccessExpression(parent)) {
      if (parent.expression === node) names.add(parent.name.text);
      // Property names are not references to a same-spelled variable.
      return;
    }
    if (ts.isElementAccessExpression(parent) && parent.expression === node && ts.isStringLiteral(parent.argumentExpression)) {
      names.add(parent.argumentExpression.text); return;
    }
    complete = true;
  });
  return complete ? undefined : [...names].sort();
}
