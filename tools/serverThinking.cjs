// Server-side translation route, shared by the Windows server.asar and the Linux executable. Both ship minified
// server modules, chunked and named differently per build, so every borrowed name is read from the bundle: from the
// OTLP traces route beside the insertion point, or imported under a zh name from whichever module the server
// already imports that declares and exports it.
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');
const walk = require('acorn-walk');

// The leading comment lines document the file and are not inserted.
const route = fs.readFileSync(path.join(__dirname, 'thinking-server.inc.js'), 'utf8').replace(/^(\/\/.*\n)+/, '');
const parse = src => acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true });

// Rename free identifiers only; property names after `.` stay.
function rename(code, names) {
  let out = '', last = 0, previous;
  for (const token of acorn.tokenizer(code, { ecmaVersion: 'latest', sourceType: 'module' })) {
    if (token.type.label === 'name' && Object.hasOwn(names, token.value) && previous?.type.label !== '.' && previous?.type.label !== '?.') {
      out += code.slice(last, token.start) + names[token.value];
      last = token.end;
    }
    previous = token;
  }
  return out + code.slice(last);
}

function exportsOf(src, file) {
  const list = [...src.matchAll(/export\{([^}]*)\}/g)].at(-1);
  if (!list) throw Error(`${file} 沒有匯出清單。`);
  return new Map(list[1].split(',').map(item => {
    const [local, exported = local] = item.trim().split(/\s+as\s+/);
    return [local, exported];
  }));
}

// Names the route borrows from other modules: kept declaration names, or a function finding a minified one.
const borrowed = {
  ThreadManagementService: 'ThreadManagementService', TextGeneration: 'TextGeneration',
  ProjectStoreV2: 'ProjectStoreV2', ServerSettingsService: 'ServerSettingsService',
  resolveProjectSettings: 'resolveProjectSettings',
  // Distinguish HttpServerResponse.jsonUnsafe (returns makeResponse) from HttpBody.jsonUnsafe.
  jsonUnsafe: src => /(?:^|[^\w$.])jsonUnsafe=\([^)]*\)=>\{[^}]*makeResponse\(/.test(src) ? ['jsonUnsafe'] : [],
  // The TextGeneration layer: `<name>=<Layer.effect>(TextGeneration,<make>).pipe(...)`.
  TextGenerationLayer: src => [...src.matchAll(/([\w$]+)=[\w$]+\(TextGeneration,[\w$]+\)\.pipe\(/g)].map(m => m[1])
};

function onlyOne(items, what) {
  if (items.length !== 1) throw Error(`找不到唯一的${what}（${items.length} 處）。`);
  return items[0];
}

// The OTLP traces route: add(`POST`, <path>, gen(function*(){ yield* authenticate(scope); let e = yield* HttpServerRequest; ...
// }).pipe(catchTags({ EnvironmentAuthInvalidError: toResponse, ... }), ...)), with orElseSucceed for the export failure.
function otlpRoute(src, ast) {
  const paths = new Set();
  const declarators = [];
  for (const node of ast.body) {
    if (node.type !== 'VariableDeclaration') continue;
    for (const d of node.declarations) {
      declarators.push([node, d]);
      if (d.init?.type === 'TemplateLiteral' && d.init.quasis[0].value.cooked === '/api/observability/v1/traces') paths.add(d.id.name);
    }
  }
  const [statement, d] = onlyOne(declarators.filter(([, d]) => d.init?.type === 'CallExpression' && d.init.arguments.length === 3 &&
    d.init.arguments[0].type === 'TemplateLiteral' && d.init.arguments[0].quasis[0].value.cooked === 'POST' &&
    paths.has(d.init.arguments[1].name)), ' OTLP 路由');
  const handler = d.init.arguments[2];
  if (handler.callee.type !== 'MemberExpression' || handler.callee.property.name !== 'pipe') throw Error('OTLP 路由的形狀不符。');
  const genCall = handler.callee.object, body = genCall.arguments[0].body.body;
  const auth = body[0].expression.argument, request = body[1].declarations[0].init.argument;
  const tags = handler.arguments[0];
  const toResponse = tags.arguments[0].properties.find(p => p.key.name === 'EnvironmentAuthInvalidError').value;
  const text = src.slice(d.start, d.end);
  // The export failure fallback closes the route's generator: `,orElseSucceed(()=>response(...)))}).pipe(`.
  const orElseSucceed = onlyOne([...text.matchAll(/,([\w$]+)\(\(\)=>[\w$]+\([^()]*\)\)\)\}\)\.pipe\(/g)], ' OTLP 失敗回應').at(1);
  return {
    statement, name: d.id.name,
    names: { add: d.init.callee.name, gen: genCall.callee.name, authenticate: auth.callee.name, operateScope: auth.arguments[0].name,
      HttpServerRequest: request.name, catchTags: tags.callee.name, toResponse: toResponse.name, orElseSucceed }
  };
}

// The bundle's names for the route's free names, the zh imports to add, and the OTLP route.
// readModule(specifier) returns the source of a module the server module imports, e.g. "./runtimeLayer-C_f5DgFI.mjs".
function serverNames(src, readModule, ast = parse(src)) {
  const imports = ast.body.filter(n => n.type === 'ImportDeclaration');
  const modules = [...new Set(imports.map(n => n.source.value).filter(v => v.startsWith('./')))]
    .map(specifier => { const source = readModule(specifier); return { specifier, source, exported: exportsOf(source, specifier) }; });
  const names = {};
  const specifiers = new Map();
  let textGenerationLayer;
  for (const [name, declared] of Object.entries(borrowed)) {
    const found = modules.flatMap(m => (typeof declared === 'function' ? declared(m.source) : [declared])
      .filter(local => m.exported.has(local) && new RegExp(`(?:^|[^\\w$.])${local.replace(/\$/g, '\\$')}(?:=|\\()`).test(m.source))
      .map(local => ({ ...m, local })));
    const { specifier, exported, local } = onlyOne(found, ` ${name} 匯出`);
    if (!specifiers.has(specifier)) specifiers.set(specifier, []);
    specifiers.get(specifier).push(`${exported.get(local)} as zh${name}`);
    names[name] = `zh${name}`;
    if (name === 'TextGenerationLayer') {
      // The server's own binding of the same export, to find how it is provided.
      const own = imports.filter(n => n.source.value === specifier).flatMap(n => n.specifiers).find(s => s.imported?.name === exported.get(local));
      if (!own) throw Error('伺服器模組沒有匯入文字產生服務的 layer。');
      textGenerationLayer = own.local.name;
    }
  }
  const lines = [...specifiers].map(([specifier, list]) => `import{${list.join(',')}}from${JSON.stringify(specifier)};`);
  // `provide(layer.pipe(provide(sourceControlRegistry)))`: how the git manager receives TextGeneration.
  const provided = [];
  walk.simple(ast, { CallExpression(node) {
    const [arg] = node.arguments;
    if (node.arguments.length !== 1 || arg?.type !== 'CallExpression' || arg.callee.type !== 'MemberExpression' ||
        arg.callee.object.name !== textGenerationLayer || arg.callee.property.name !== 'pipe' || arg.arguments.length !== 1) return;
    const inner = arg.arguments[0];
    if (inner.type === 'CallExpression' && inner.arguments.length === 1 && inner.arguments[0].type === 'Identifier') provided.push(`${inner.callee.name} ${inner.arguments[0].name}`);
  } });
  if (!provided.length || new Set(provided).size !== 1) throw Error(`找不到文字產生服務 layer 的提供方式：${[...new Set(provided)].join('; ')}`);
  [names.provide, names.sourceControlRegistry] = provided[0].split(' ');
  const otlp = otlpRoute(src, ast);
  Object.assign(names, otlp.names);
  return { names, lines, otlp };
}

function patchServer(src, readModule) {
  const ast = parse(src);
  const { names, lines, otlp } = serverNames(src, readModule, ast);
  // Register beside the OTLP route in the route list (its only use besides the declaration).
  const uses = [];
  walk.simple(ast, { CallExpression(node) { for (const a of node.arguments) if (a.type === 'Identifier' && a.name === otlp.name) uses.push(a); } });
  const use = onlyOne(uses, ' OTLP 路由登錄');
  const registration = rename('layerZhThinkingTranslation.pipe(provide(TextGenerationLayer.pipe(provide(sourceControlRegistry)))),', names);
  const insertion = lines.join('') + '\n' + rename(route, names) + '\n';
  // The registration comes after the declaration, so apply it first.
  if (use.start < otlp.statement.end) throw Error('OTLP 路由在宣告前就被登錄。');
  src = src.slice(0, use.start) + registration + src.slice(use.start);
  return src.slice(0, otlp.statement.start) + insertion + src.slice(otlp.statement.start);
}

// Same-length rewrite for the Linux executable: drop `/* @__PURE__ */` annotations (minifier hints, no runtime effect)
// from the end of the module until the patched module fits, then pad with spaces.
function fitLength(src, size) {
  const comments = [];
  acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true,
    onComment: (block, text, from, to) => { if (block && text === ' @__PURE__ ') comments.push([from, to]); } });
  let excess = Buffer.byteLength(src) - size, removed = 0;
  const kept = [];
  while (excess > 0) {
    const range = comments.pop();
    if (!range) throw Error('可移除的 @__PURE__ 註記不足以容納補丁。');
    // Between two words with no space (`return/* @__PURE__ */f()`), removing it would join them.
    if (/[\w$]/.test(src[range[0] - 1]) && /[\w$]/.test(src[range[1]])) continue;
    // A following space belongs to the annotation (`/* @__PURE__ */ new Map`) unless it separates two words.
    const to = src[range[1]] === ' ' && !/[\w$]/.test(src[range[0] - 1]) ? range[1] + 1 : range[1];
    kept.push([range[0], to]);
    excess -= to - range[0];
    removed++;
  }
  for (const [from, to] of kept) src = src.slice(0, from) + src.slice(to);
  return { src: src + ' '.repeat(-excess), removed };
}

module.exports = { patchServer, serverNames, fitLength, rename };
