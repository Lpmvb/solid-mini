import ts from 'typescript-compiler';
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runtimeUsage } from './runtime-usage.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const nativeTags = new Set(['view', 'text', 'button', 'input', 'image', 'scroll-view', 'block']);
const eventNames = new Map(['Tap', 'LongPress', 'Input', 'Change', 'Confirm', 'Focus', 'Blur',
  'TouchStart', 'TouchMove', 'TouchEnd', 'TouchCancel', 'Scroll', 'ScrollToUpper', 'ScrollToLower']
  .map(name => [`on${name}`, name.toLowerCase()]));
const xml = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const invocation = (slot, extra = '') => `<template is="{{${slot}.t}}" data="{{...${slot}${extra ? `, ${extra}` : ''}}}"/>`;
const textTemplate = '<template name="sm_text">{{v}}</template>';
const listTemplate = extra => `<template name="sm_list"><block wx:for="{{items}}" wx:key="k">${invocation('item.node', extra)}</block></template>`;
const recursiveTag = 'sm-internal-node';
const scopedBody = (body, scope, properties = []) => body.replace(/\{\{([\s\S]*?)\}\}/g, (_, value) => {
  let expression = value.replace(/(^|[^\w$.]|\.\.\.)([vcen]\d+)\b/g,
    (_, prefix, slot) => `${prefix}${scope}.${slot}`);
  for (const key of properties) expression = expression.replace(
    new RegExp(`(?<![\\w$.])__sm_p_${key.replaceAll('$', '\\$')}(?![\\w$]|\\s*:)`, 'g'), () => key);
  return `{{${expression}}}`;
});

export class CompileError extends Error {
  constructor(file, node, message) {
    const { line, character } = file.getLineAndCharacterOfPosition(node.getStart(file));
    super(`${file.fileName}:${line + 1}:${character + 1}: ${message}`);
    this.name = 'CompileError';
    this.location = { file: file.fileName, line: line + 1, column: character,
      lineText: file.text.split(/\r?\n/)[line] };
  }
}

/** Compile one module. Imported TSX modules are assembled by buildPage. */
export function compileModule(source, { filename = 'page.tsx', page = false, component = false,
  allowSlots = component, nativeContext = component, nativeComponents = {}, componentOptions = '{}', nativeProperties = [] } = {}) {
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const fail = (node, message) => { throw new CompileError(file, node, message); };
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
  const literal = node => node.text.replace(/&(#x[\da-f]+|#\d+|[a-z][\da-z]*);/gi, (raw, name) => {
    if (!name.startsWith('#')) {
      if (Object.hasOwn(entities, name)) return entities[name];
      return fail(node, `Unsupported JSX entity ${raw}; use a JavaScript string expression`);
    }
    const value = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    if (value > 0x10ffff || value === 0 || value >= 0xd800 && value <= 0xdfff) fail(node, 'Invalid JSX character entity');
    return String.fromCodePoint(value);
  });
  if (file.parseDiagnostics.length) {
    const diagnostic = file.parseDiagnostics[0];
    throw new CompileError(file, { getStart: () => diagnostic.start ?? 0 },
      ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
  }
  const nativeForNames = new Set(file.statements.filter(ts.isImportDeclaration)
    .filter(node => node.moduleSpecifier.text === 'solid-js' && !node.importClause?.isTypeOnly)
    .flatMap(node => ts.isNamedImports(node.importClause?.namedBindings ?? {})
      ? node.importClause.namedBindings.elements.filter(specifier => !specifier.isTypeOnly && (specifier.propertyName ?? specifier.name).text === 'For')
        .map(specifier => specifier.name.text) : []));
  const inspect = node => {
    if (ts.isIdentifier(node) && node.text.startsWith('__sm_')) fail(node, 'The __sm_ prefix is reserved for generated code');
    if ((ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)
      || ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && ts.isIdentifier(node.name ?? {})) {
      nativeForNames.delete(node.name.text);
    }
    ts.forEachChild(node, inspect);
  };
  inspect(file);
  const prefix = `sm_${createHash('sha256').update(filename).digest('hex').slice(0, 12)}`;
  const templates = [];
  const f = ts.factory;
  const id = name => f.createIdentifier(name);
  const str = text => f.createStringLiteral(text);
  const arrow = body => f.createArrowFunction(undefined, undefined, [], undefined,
    f.createToken(ts.SyntaxKind.EqualsGreaterThanToken), body);
  const object = entries => f.createObjectLiteralExpression(entries.map(([name, value]) =>
    f.createPropertyAssignment(name, value)), true);
  const getters = entries => f.createObjectLiteralExpression(entries.map(([name, value]) =>
    f.createGetAccessorDeclaration(undefined, str(name), [], undefined,
      f.createBlock([f.createReturnStatement(value)], true))), true);
  const nativeNames = new Set(nativeProperties);
  const nativeAliases = nativeProperties.map(key => `__sm_p_${key}: __sm_p_${key}`).join(', ');
  const forwardNative = slot => invocation(slot, nativeContext ? nativeAliases : '');
  function nativeTextPath(node) {
    if (!component || !nativeNames.size) return;
    const parts = [];
    let base = node;
    while (ts.isPropertyAccessExpression(base) && !base.questionDotToken) {
      if (!/^[A-Za-z_$][\w$]*$/.test(base.name.text)
        || ['__proto__', 'prototype', 'constructor'].includes(base.name.text)) return;
      parts.unshift(base.name.text); base = base.expression;
    }
    if (!ts.isIdentifier(base) || !nativeNames.has(parts[0])) return;
    let scope = node.parent;
    while (scope && !ts.isFunctionLike(scope)) scope = scope.parent;
    if (!scope || scope.parameters.length !== 1 || scope.parameters[0].dotDotDotToken || !ts.isIdentifier(scope.parameters[0].name)
      || scope.parameters[0].name.text !== base.text) return;
    const entry = ts.isFunctionDeclaration(scope)
      ? scope.modifiers?.some(m => m.kind === ts.SyntaxKind.DefaultKeyword)
      : (ts.isArrowFunction(scope) || ts.isFunctionExpression(scope)) && ts.isExportAssignment(scope.parent);
    if (!entry) return;
    // A local shadow or reassignment invalidates the link to the native property.
    let safe = true;
    const writesProps = target => {
      if (ts.isIdentifier(target) && target.text === base.text) safe = false;
      ts.forEachChild(target, writesProps);
    };
    const inspectScope = value => {
      if (scope.name && ts.isIdentifier(value) && value.text === scope.name.text) safe = false;
      if (ts.isVariableDeclaration(value) || ts.isParameter(value) || ts.isBindingElement(value)
        || ts.isFunctionDeclaration(value) || ts.isClassDeclaration(value)) {
        if (value !== scope && value !== scope.parameters[0] && value.name?.getText(file) === base.text) safe = false;
      }
      if (ts.isBinaryExpression(value) && ts.isAssignmentOperator(value.operatorToken.kind)) {
        writesProps(value.left);
      }
      if ((ts.isPrefixUnaryExpression(value) || ts.isPostfixUnaryExpression(value))
        && [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(value.operator)) writesProps(value.operand);
      if (ts.isForOfStatement(value) || ts.isForInStatement(value)) writesProps(value.initializer);
      if (ts.isDeleteExpression(value)) writesProps(value.expression);
      ts.forEachChild(value, inspectScope);
    };
    inspectScope(scope.body);
    return safe ? `__sm_p_${parts.join('.')}` : undefined;
  }
  let defaultName, nativeRoot;
  function rootTemplate(body) {
    let value = body;
    if (ts.isBlock(body)) {
      const returns = [];
      const collect = node => {
        if (ts.isFunctionLike(node)) return;
        if (ts.isReturnStatement(node)) returns.push(node);
        ts.forEachChild(node, collect);
      };
      collect(body);
      if (returns.length !== 1 || returns[0] !== body.statements.at(-1)) return;
      value = returns[0].expression;
    }
    while (value && ts.isParenthesizedExpression(value)) value = value.expression;
    if (value && ts.isCallExpression(value) && ts.isIdentifier(value.expression)
      && value.expression.text === '__sm_template' && ts.isStringLiteral(value.arguments[0])) return value.arguments[0].text;
  }
  const transformer = context => {
    const visit = node => {
      if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) return compileElement(node);
      if ((page || component) && ts.isFunctionDeclaration(node) && node.modifiers?.some(m => m.kind === ts.SyntaxKind.DefaultKeyword)) {
        defaultName = node.name?.text ?? '__sm_Page';
        const body = ts.visitNode(node.body, visit);
        if (component) nativeRoot = rootTemplate(body);
        return f.updateFunctionDeclaration(node, node.modifiers, node.asteriskToken, id(defaultName),
          node.typeParameters, node.parameters, node.type, body);
      }
      if ((page || component) && ts.isExportAssignment(node) && !node.isExportEquals) {
        defaultName = '__sm_Page';
        const value = ts.visitNode(node.expression, visit);
        let entry = value;
        while (ts.isParenthesizedExpression(entry)) entry = entry.expression;
        if (component && (ts.isArrowFunction(entry) || ts.isFunctionExpression(entry))) nativeRoot = rootTemplate(entry.body);
        return [f.createVariableStatement(undefined, f.createVariableDeclarationList([
          f.createVariableDeclaration(defaultName, undefined, undefined, value),
        ], ts.NodeFlags.Const)), f.updateExportAssignment(node, node.modifiers, id(defaultName))];
      }
      return ts.visitEachChild(node, visit, context);
    };
    const expression = node => ts.visitNode(node, visit);
    const childrenOf = node => ts.isJsxElement(node) || ts.isJsxFragment(node) ? node.children : [];
    function attributeValue(attr) {
      if (!attr.initializer) return f.createTrue();
      if (ts.isStringLiteral(attr.initializer)) return str(literal(attr.initializer));
      if (!ts.isJsxExpression(attr.initializer) || !attr.initializer.expression) fail(attr, 'Expected an attribute expression');
      return expression(attr.initializer.expression);
    }
    function logicalComponent(node) {
      const opening = ts.isJsxElement(node) ? node.openingElement : node;
      if (!ts.isIdentifier(opening.tagName)) fail(opening, 'Only named function components are supported in this slice');
      const entries = [];
      const names = new Set();
      for (const attr of opening.attributes.properties) {
        if (ts.isJsxSpreadAttribute(attr)) fail(attr, 'Spread props are not supported yet');
        const name = attr.name.getText(file);
        if (names.has(name)) fail(attr, `Duplicate prop: ${name}`);
        names.add(name);
        entries.push([name, attributeValue(attr)]);
      }
      const children = childrenOf(node).filter(child => !ts.isJsxText(child) || child.text.trim());
      if (children.length) {
        if (names.has('children')) fail(node, 'children cannot be provided both as a prop and nested content');
        if (children.length === 1 && ts.isJsxExpression(children[0]) && children[0].expression) {
          entries.push(['children', expression(children[0].expression)]);
        } else {
          entries.push(['children', compileTemplate(children)]);
        }
      }
      return f.createCallExpression(id('__sm_createComponent'), undefined, [opening.tagName, getters(entries)]);
    }
    function compileElement(node) {
      if (!ts.isJsxFragment(node)) {
        const opening = ts.isJsxElement(node) ? node.openingElement : node;
        const tag = opening.tagName.getText(file);
        if (/^[A-Z]/.test(tag)) return logicalComponent(node);
      }
      return compileTemplate([node]);
    }
    function compileTemplate(nodes) {
      const name = `${prefix}_${templates.length}`;
      const position = templates.length;
      templates.push('');
      const bindings = [], events = [], children = [], nativeText = [], nativeLists = [];
      const child = (value, inline) => {
        const slot = `c${children.length}`;
        children.push([slot, arrow(value)]);
        if (inline !== undefined) {
          nativeLists.push([slot, str(inline.name)]);
          return `<block wx:for="{{${slot}.items}}" wx:key="k">${scopedBody(inline.body, 'item')}</block>`;
        }
        return forwardNative(slot);
      };
      function nativeForBody(node, value) {
        const opening = node.openingElement;
        if (!opening || !nativeForNames.has(opening.tagName.getText(file))
          || opening.attributes.properties.some(attr => attr.name?.getText(file) === 'fallback')) return;
        const content = node.children.filter(child => !ts.isJsxText(child) || child.text.trim());
        const callback = content.length === 1 && ts.isJsxExpression(content[0]) && content[0].expression;
        if (!callback || !ts.isArrowFunction(callback) || !ts.isJsxSelfClosingElement(callback.body)
          || /^[A-Z]/.test(callback.body.tagName.getText(file))) return;
        const getter = value.arguments[1].properties.find(prop => prop.name.text === 'children');
        const row = getter.body.statements[0].expression.body;
        if (!ts.isCallExpression(row) || row.expression.text !== '__sm_template' || !ts.isStringLiteral(row.arguments[0])) return;
        const definition = templates.find(text => text.startsWith(`<template name="${row.arguments[0].text}">`));
        return definition && { name: row.arguments[0].text, body: definition.slice(definition.indexOf('>') + 1, -'</template>'.length) };
      }
      function emit(node) {
        if (ts.isJsxText(node)) {
          // JSX's newline indentation is formatting; same-line spaces survive.
          const lines = literal(node).replaceAll('\r', '').split('\n');
          const value = lines.map((line, i) => {
            let text = line.replaceAll('\t', ' ');
            if (i) text = text.trimStart();
            if (i < lines.length - 1) text = text.trimEnd();
            return text;
          }).filter(Boolean).join(' ');
          if (value.includes('{{')) fail(node, 'Literal WXML delimiters must be passed through a text expression');
          return xml(value);
        }
        if (ts.isJsxExpression(node)) {
          if (!node.expression) return '';
          const nativePath = nativeTextPath(node.expression);
          if (nativePath) {
            const slot = `n${nativeText.length}`;
            nativeText.push([slot, arrow(expression(node.expression))]);
            // False/null/undefined already fall through to blank; preserve numeric zero.
            return `{{${slot} ? ${slot}.v : (${nativePath} === true ? '' : (${nativePath} || (${nativePath} === 0 ? 0 : '')))}}`
              + forwardNative(`${slot}.node`).replace('<template ', `<template wx:if="{{${slot}.complex}}" `);
          }
          return child(arrow(expression(node.expression)));
        }
        if (ts.isJsxFragment(node)) return node.children.map(emit).join('');
        if (!ts.isJsxElement(node) && !ts.isJsxSelfClosingElement(node)) fail(node, 'Unsupported JSX child');
        const opening = ts.isJsxElement(node) ? node.openingElement : node;
        const tag = opening.tagName.getText(file);
        if (/^[A-Z]/.test(tag)) {
          const value = logicalComponent(node);
          return child(value, nativeForBody(node, value));
        }
        const custom = Object.hasOwn(nativeComponents, tag);
        if (!nativeTags.has(tag) && !custom && !(allowSlots && tag === 'slot')) fail(opening, `Unsupported native tag: ${tag}`);
        const attrs = [], names = new Set();
        for (const attr of opening.attributes.properties) {
          if (ts.isJsxSpreadAttribute(attr)) fail(attr, 'Spread attributes are not supported yet');
          const key = attr.name.getText(file);
          if (names.has(key)) fail(attr, `Duplicate attribute: ${key}`);
          names.add(key);
          if (key.startsWith('data-sm-') || key.startsWith('wx:') || /^(bind|catch|capture-)/.test(key)) {
            fail(attr, 'Use JSX events and Solid control flow; native directives/internal datasets are reserved');
          }
          if (eventNames.has(key) || custom && /^on[A-Z][a-zA-Z0-9]*$/.test(key)) {
            if (!attr.initializer || !ts.isJsxExpression(attr.initializer)) fail(attr, 'An event requires a function expression');
            const type = eventNames.get(key) ?? key.slice(2).toLowerCase();
            const slot = `e${events.length}`;
            events.push([slot, arrow(attributeValue(attr))]);
            attrs.push(`data-sm-${type}="{{${slot}}}"`, `bind${type}="__sm_event"`);
          } else {
            if (key.startsWith('on') || ['ref', 'children', 'key'].includes(key)) fail(attr, `Unsupported attribute: ${key}`);
            if (!/^[a-z][a-z0-9-]*$/.test(key)) fail(attr, 'Native attributes use lowercase names');
            if (attr.initializer && ts.isStringLiteral(attr.initializer)) {
              const value = literal(attr.initializer);
              if (value.includes('{{')) fail(attr, 'Literal WXML delimiters must use an expression');
              attrs.push(`${key}="${xml(value)}"`);
            } else {
              const slot = `v${bindings.length}`;
              bindings.push([slot, arrow(attributeValue(attr))]);
              attrs.push(`${key}="{{${slot}}}"`);
            }
          }
        }
        return `<${tag}${attrs.length ? ` ${attrs.join(' ')}` : ''}>${childrenOf(node).map(emit).join('')}</${tag}>`;
      }
      const body = nodes.map(emit).join('');
      templates[position] = `<template name="${name}">${body}</template>`;
      return f.createCallExpression(id('__sm_template'), undefined,
        [str(name), object(bindings), object(events), object(children),
          ...(nativeText.length || nativeLists.length ? [object(nativeText)] : []),
          ...(nativeLists.length ? [object(nativeLists)] : [])]);
    }
    return node => ts.visitNode(node, visit);
  };
  {
    const emitted = ts.transpileModule(source, { fileName: filename,
      compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext, sourceMap: true, inlineSources: true },
      transformers: { before: [transformer] } });
    if ((page || component) && !defaultName) fail(file, 'A page/component must default-export a function component');
    const header = `import { template as __sm_template${page ? ', mountPage as __sm_mountPage' : ''}${component ? ', mountComponent as __sm_mountComponent' : ''} } from 'solid-mini/renderer';\n` +
      `import { createComponent as __sm_createComponent } from 'solid-js';\n`;
    const map = JSON.parse(emitted.sourceMapText);
    map.mappings = ';;' + map.mappings;
    map.sourcesContent = [source];
    const code = header + emitted.outputText.replace(/\/\/# sourceMappingURL=.*\n?$/, '')
      + (page ? `\n__sm_mountPage(${defaultName});\n` : '')
      + (component ? `\n__sm_mountComponent(${defaultName}, ${componentOptions}${nativeRoot ? `, ${JSON.stringify(nativeRoot)}` : ''});\n` : '')
      + `\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString('base64')}\n`;
    return { code, templates, map, wxml: templates.join('\n'), nativeRoot };
  }
}

/** Single-page build with one shared client runtime, including imported TSX. */
export async function buildRuntime({ outfile, minify = false, development = false, exports: names }) {
  await mkdir(path.dirname(outfile), { recursive: true });
  const vendor = await build({
    stdin: { contents: `export ${names ? `{${names.join(',')}}` : '*'} from './compiler/runtime-entry.ts';`, resolveDir: root },
    outfile, bundle: true, format: 'cjs', platform: 'neutral', target: 'es2020',
    conditions: development ? ['browser', 'development'] : ['browser'], minify, metafile: true,
    banner: { js: 'var queueMicrotask = typeof queueMicrotask === "function" ? queueMicrotask : function(fn) { Promise.resolve().then(fn); };' },
  });
  return { file: path.resolve(outfile), inputs: Object.keys(vendor.metafile.inputs).filter(file => file !== '<stdin>') };
}

function optionsSource(value) {
  if ([String, Number, Boolean, Array, Object].includes(value)) return value.name;
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(optionsSource).join(',')}]`;
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return `{${Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}:${optionsSource(item)}`).join(',')}}`;
  }
  throw new TypeError('Component declarations accept JSON values and String/Number/Boolean/Array/Object constructors');
}

export async function buildComponent(options) {
  return buildPage({ ...options, kind: 'component' });
}

export async function buildPage({ entry, outdir, minify = false, development = false, runtime,
  kind = 'page', properties = {}, options = {}, config = {}, name = 'index' }) {
  entry = await realpath(path.resolve(entry));
  outdir = path.resolve(outdir);
  if (path.extname(entry) !== '.tsx') throw new Error('The page entry must be a .tsx file');
  const modules = new Map();
  const conditions = development ? ['browser', 'development'] : ['browser'];
  if (!['page', 'component'].includes(kind)) throw new Error('Unknown build kind');
  const vendor = runtime ?? { file: path.join(outdir, 'vendor/solid-mini.js'), inputs: [] };
  const runtimeFile = vendor.file;
  const runtimeImport = path.relative(outdir, runtimeFile).split(path.sep).join('/');
  const externalRuntime = runtimeImport.startsWith('.') ? runtimeImport : `./${runtimeImport}`;
  const componentOptions = optionsSource({ properties, options });
  const nativeComponents = config.usingComponents ?? {};
  if (Object.hasOwn(nativeComponents, recursiveTag)) throw new TypeError(`${recursiveTag} is reserved for generated code`);
  for (const [tag, target] of Object.entries(nativeComponents)) {
    if (!/^[a-z][a-z0-9]*-[a-z0-9-]+$/.test(tag) || typeof target !== 'string' || !target) {
      throw new TypeError(`Invalid usingComponents entry: ${tag}`);
    }
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(name)) throw new Error('Invalid output name');
  const output = path.join(outdir, `${name}.js`);
  const result = await build({ entryPoints: [entry], outfile: output, bundle: true, format: 'cjs', platform: 'neutral',
    target: 'es2020', sourcemap: true, minify, conditions, metafile: true, plugins: [{
      name: 'solid-mini-tsx', setup(builder) {
      builder.onResolve({ filter: /^(solid-js|@solidjs\/signals|solid-mini|solid-mini\/renderer)$/ }, () =>
          ({ path: externalRuntime, external: true }));
        builder.onLoad({ filter: /\.tsx$/ }, async args => {
          try {
          const compiled = compileModule(await readFile(args.path, 'utf8'), {
            filename: path.relative(path.dirname(entry), args.path).split(path.sep).join('/'),
            page: args.path === entry && kind === 'page', component: args.path === entry && kind === 'component',
            allowSlots: kind === 'component', nativeContext: kind === 'component',
            nativeComponents, componentOptions, nativeProperties: Object.keys(properties),
          });
          modules.set(args.path, compiled);
          return { contents: compiled.code, loader: 'ts', resolveDir: path.dirname(args.path) };
          } catch (error) {
            if (!(error instanceof CompileError)) throw error;
            return { errors: [{ text: error.message, location: { ...error.location, file: args.path } }] };
          }
        });
      },
    }] });
  const nativeData = kind === 'component'
    ? Object.keys(properties).map(key => {
      if (!/^[A-Za-z_$][\w$]*$/.test(key)) throw new TypeError(`Invalid native property: ${key}`);
      return `__sm_p_${key}:${key}`;
    }).join(',') : '';
  const aliases = kind === 'component' ? Object.keys(properties).map(key => `__sm_p_${key}: __sm_p_${key}`).join(', ') : '';
  const compiledEntry = modules.get(entry);
  const rootTemplateText = compiledEntry.nativeRoot && compiledEntry.templates.find(text => text.startsWith(`<template name="${compiledEntry.nativeRoot}">`));
  const rootBody = rootTemplateText?.slice(rootTemplateText.indexOf('>') + 1, -'</template>'.length);
  const rootInvocation = rootBody === undefined ? invocation('__sm', nativeData)
    : `<block wx:if="{{__sm.r}}">${scopedBody(rootBody, '__sm', Object.keys(properties))}</block>`;
  const recursiveData = kind === 'component' && Object.keys(properties).length
    ? ` native="{{ {${Object.keys(properties).map(key => `${key}: __sm_p_${key}`).join(',')}} }}"` : '';
  const recursiveTemplate = `<template name="sm_recursive"><${recursiveTag} node="{{node}}"${recursiveData} bindsmrelay="__sm_relay"/></template>`;
  const definitions = [textTemplate, listTemplate(aliases), recursiveTemplate,
    ...[...modules].sort(([a], [b]) => a.localeCompare(b)).flatMap(([, compiled]) => compiled.templates),
  ].join('\n');
  const wxml = [definitions, rootInvocation].join('\n');
  const recursiveDirectory = path.join(outdir, `${name}.recursive`);
  await mkdir(recursiveDirectory, { recursive: true });
  const recursiveComponents = Object.fromEntries(Object.entries(nativeComponents).map(([tag, target]) => [tag,
    target.startsWith('.') ? '../' + target : target]));
  const recursiveAliases = Object.keys(properties).map(key => `__sm_p_${key}: native.${key}`).join(', ');
  await writeFile(path.join(recursiveDirectory, 'index.wxml'), definitions + '\n'
    + `<block wx:if="{{node}}">${invocation('node', recursiveAliases)}</block>\n`);
  await writeFile(path.join(recursiveDirectory, 'index.json'), JSON.stringify({ component: true,
    usingComponents: { ...recursiveComponents, [recursiveTag]: './index' } }, null, 2) + '\n');
  await writeFile(path.join(recursiveDirectory, 'index.js'), `Component({
  options: { virtualHost: true, styleIsolation: 'shared' },
  properties: { node: { type: Object, value: null }, native: { type: Object, value: null } },
  methods: {
    __sm_event(event) { this.triggerEvent('smrelay', event); },
    __sm_relay(event) { this.triggerEvent('smrelay', event.detail); }
  }
});\n`);
  await writeFile(path.join(outdir, `${name}.wxml`), wxml + '\n');
  await writeFile(path.join(outdir, `${name}.json`), JSON.stringify({ ...config,
    usingComponents: { ...nativeComponents, [recursiveTag]: `./${name}.recursive/index` },
    ...(kind === 'component' ? { component: true } : {}) }, null, 2) + '\n');
  if (!runtime) Object.assign(vendor, await buildRuntime({ outfile: runtimeFile, minify, development,
    exports: await runtimeUsage(output, runtimeFile) }));
  return { javascript: output, wxml: path.join(outdir, `${name}.wxml`), runtime: runtimeFile,
    modules: [...modules.keys()], inputs: Object.keys(result.metafile.inputs).map(file => path.resolve(file)), runtimeInputs: vendor.inputs };
}

export { buildApp, watchApp } from './app.mjs';
