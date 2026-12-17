import ts from 'typescript-compiler';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Inspect esbuild's final CJS, after it has removed unused source imports.
// An escaping namespace keeps the complete API instead of guessing its keys.
// Bindings are resolved by walking scopes, so each file does not need a type checker.
function unwrap(node) {
  let top = node;
  while (
    ts.isParenthesizedExpression(top.parent)
    || (ts.isCallExpression(top.parent) && top.parent.expression !== top && top.parent.arguments[0] === top)
  ) top = top.parent;
  return top;
}

function statementsOf(node) {
  if (ts.isSourceFile(node) || ts.isModuleBlock(node) || ts.isBlock(node)) return node.statements;
  if (ts.isFunctionLike(node) && node.body && ts.isBlock(node.body)) return node.body.statements;
  return undefined;
}

function bindsName(name, node) {
  if (!node) return false;
  if (ts.isIdentifier(node)) return node.text === name;
  if (ts.isObjectBindingPattern(node) || ts.isArrayBindingPattern(node)) {
    return node.elements.some(element => ts.isBindingElement(element) && bindsName(name, element.name));
  }
  return false;
}

function initializerBindings(initializer, name) {
  if (!initializer || !ts.isVariableDeclarationList(initializer)) return;
  for (const declaration of initializer.declarations) if (bindsName(name, declaration.name)) return declaration.name;
}

function resolveBinding(ident) {
  const name = ident.text;
  let scope = ident.parent;
  while (scope) {
    if (ts.isFunctionLike(scope)) {
      for (const param of scope.parameters) if (bindsName(name, param.name)) return param.name;
      if (ts.isFunctionDeclaration(scope) && scope.name && scope.name.text === name) return scope.name;
    }
    if (ts.isClassDeclaration(scope) && scope.name && scope.name.text === name) return scope.name;
    if (ts.isCatchClause(scope) && scope.variableDeclaration && bindsName(name, scope.variableDeclaration.name)) {
      return scope.variableDeclaration.name;
    }
    if (ts.isForStatement(scope) || ts.isForInStatement(scope) || ts.isForOfStatement(scope)) {
      const bound = initializerBindings(scope.initializer, name);
      if (bound) return bound;
    }
    const statements = statementsOf(scope);
    if (statements) {
      for (const statement of statements) {
        if (ts.isFunctionDeclaration(statement) && statement.name && statement.name.text === name) return statement.name;
        if (ts.isClassDeclaration(statement) && statement.name && statement.name.text === name) return statement.name;
        if (!ts.isVariableStatement(statement)) continue;
        for (const declaration of statement.declarationList.declarations) {
          if (bindsName(name, declaration.name) && declaration.name !== ident) return declaration.name;
        }
      }
    }
    scope = scope.parent;
  }
}

export async function runtimeUsage(javascript, runtimeFile) {
  const source = ts.createSourceFile(javascript, await readFile(javascript, 'utf8'), ts.ScriptTarget.Latest, true);
  const names = new Set(['flush']);
  let complete = false;
  const runtimePath = path.resolve(runtimeFile);
  const aliasDecls = new Set();
  const visitRequire = node => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'require'
      && node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0])
      && path.resolve(path.dirname(javascript), node.arguments[0].text) === runtimePath) {
      const top = unwrap(node);
      if (ts.isVariableDeclaration(top.parent) && ts.isIdentifier(top.parent.name)) aliasDecls.add(top.parent.name);
      else if (ts.isPropertyAccessExpression(top.parent) && top.parent.expression === top) names.add(top.parent.name.text);
      else if (!ts.isExpressionStatement(top.parent)) complete = true;
    }
    ts.forEachChild(node, visitRequire);
  };
  visitRequire(source);
  const isNonValueIdentifier = (node, parent) => (
    (ts.isPropertyAssignment(parent) && parent.name === node)
    || (ts.isMethodDeclaration(parent) && parent.name === node)
    || (ts.isGetAccessorDeclaration(parent) && parent.name === node)
    || (ts.isSetAccessorDeclaration(parent) && parent.name === node)
    || (ts.isBindingElement(parent) && parent.propertyName === node)
    || (ts.isLabeledStatement(parent) && parent.label === node)
    || (ts.isBreakOrContinueStatement(parent) && parent.label === node)
  );
  const visitUse = node => {
    if (ts.isIdentifier(node) && !aliasDecls.has(node) && !isNonValueIdentifier(node, node.parent)) {
      const resolved = resolveBinding(node);
      if (resolved && aliasDecls.has(resolved)) {
        const parent = node.parent;
        if (ts.isPropertyAccessExpression(parent)) {
          if (parent.expression === node) names.add(parent.name.text);
        } else if (ts.isElementAccessExpression(parent) && parent.expression === node
          && ts.isStringLiteral(parent.argumentExpression)) names.add(parent.argumentExpression.text);
        else complete = true;
      }
    }
    ts.forEachChild(node, visitUse);
  };
  visitUse(source);
  return complete ? undefined : [...names].sort();
}
