const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { webcrypto } = require('node:crypto');
const { TextEncoder } = require('node:util');
const { patchExpandedReasoningRenderer } = require('./patchThinkingRender.cjs');
const { serverNames, fitLength } = require('./serverThinking.cjs');
const { readArchive } = require('./asarRewrite');
const acorn = require('acorn');
const walk = require('acorn-walk');
const patchedServer = process.env.T3_ZH_TEST_SERVER_ASAR ?? path.join(__dirname, '../builds/0.1.18/zh-release/server.asar');

test('成品的一般行內程式碼外框與回覆等高，保留等寬字、檔案連結及原有反白範圍', { skip: !fs.existsSync(patchedServer) }, () => {
  const archive = readArchive(patchedServer);
  function client(pattern) {
    const matches = archive.files.filter(([p]) => pattern.test(p));
    assert.equal(matches.length, 1);
    return archive.read(matches[0][1]).toString('utf8');
  }
  function readFunction(source, name, context) {
    const start = source.indexOf('function ' + name + '(');
    assert.notEqual(start, -1, name);
    const end = acorn.parseExpressionAt(source, start, { ecmaVersion: 'latest' }).end;
    return vm.runInNewContext('(' + source.slice(start, end) + ')', context);
  }
  const parser = client(/\/client\/assets\/PierreEntryIcon-[\w-]+\.js$/);
  const markdown = client(/\/client\/assets\/ChatMarkdown-[\w-]+\.js$/);
  const prepare = readFunction(parser, 'bk', { ZO: (node, tag) => node.tagName === tag });
  const element = (tagName, ...children) => ({ type: 'element', tagName, properties: {}, children });
  function inline(value, userMessage = false, parent = 'div') {
    const text = { type: 'text', value };
    const code = element('code', text);
    prepare(element('div', element(parent, code)), { options: { extensions: { userMessage } } }, false, false);
    assert.equal(code.children.length, 1);
    return { code, text };
  }
  // A plain paragraph takes the static HTML path and never calls the file-link component.
  const { code, text } = inline('const ready = true');
  assert.equal(code.properties.dataInlineCode, '');
  assert.equal(code.children[0].tagName, 'span');
  assert.equal(code.children[0].children[0], text);
  const ry = readFunction(markdown, 'ry', {
    Jv: new Set(), ty: value => value, ny: value => value, ey: () => ({ name: 'data-inline-code' })
  });
  const htmlOf = readFunction(markdown, 'Qv', {
    Xv: new WeakMap(), ry, Zv: readFunction(markdown, 'Zv', {})
  });
  assert.equal(htmlOf(element('p', code), { variant: '0', staticElement: e => e }),
    '<code data-inline-code=""><span>const ready = true</span></code>');
  for (const [user, parent] of [[true, 'div'], [false, 'pre'], [false, 'a']]) {
    const original = inline('sample', user, parent);
    assert.equal(original.code.children[0], original.text);
  }

  // The file lookup and React renderer must both see the same path through the span.
  const pathText = 'example.ts';
  const file = { filePath: pathText };
  const linked = inline(pathText).code;
  assert.equal(readFunction(markdown, 'R2', {})(linked), pathText);
  const X = { isValidElement: node => !!node?.props, use: () => ({
    inlineCodeFileLinkMetaByText: new Map([[pathText, file]]), windowsDrivePaths: true,
    fileLinkChip: target => target
  }) };
  const render = readFunction(markdown, 'Z4', {
    Z: { c: () => [] }, X, W4: {}, pv: readFunction(markdown, 'pv', { X }), L1: () => null, Rt: () => null
  });
  assert.equal(render({ node: linked, children: { type: 'span', props: { children: pathText } } }), file);
  const html = client(/\/client\/index\.html$/);
  const style = html.match(/<style id="zh-response-code">([\s\S]*?)<\/style>/)?.[1];
  assert.ok(style, '缺少回覆行內程式碼樣式');
  assert.match(style, /\[data-message-role="assistant"\] \.chat-markdown code\[data-inline-code\]:has\(> span:only-child\)\s*\{[^}]*font-family: inherit;[^}]*font-size: inherit;[^}]*border-block-width: 0;/);
  assert.match(style, /code\[data-inline-code\] > span:only-child\s*\{[^}]*var\(--default-mono-font-family, monospace\)[^}]*vertical-align: middle;/);
});

test('成品的反白選單只接收引用與側聊，回覆仍有獨立的朗讀和跳段定位', { skip: !fs.existsSync(patchedServer) }, () => {
  const archive = readArchive(patchedServer);
  const timelines = archive.files.filter(([p]) => /\/client\/assets\/ReadOnlyThreadTimeline-[\w-]+\.js$/.test(p));
  assert.equal(timelines.length, 1);
  const source = archive.read(timelines[0][1]).toString('utf8');
  const expression = source.match(/Es=(\([^;]*?\)&&vn\?\(0,Z\.jsx\)\(C1,\{isWorking:p,viewport:ii,threadRef:vn,[^;]*?\}\):null),/);
  assert.ok(expression, '找不到反白選單');
  const menu = (l, d) => vm.runInNewContext(expression[1], {
    l, d, xr: { canRead: () => true }, vn: {}, p: false, ii: {}, u: 'shortcut',
    C1: 'toolbar', Z: { jsx: (_, props) => props }
  });
  assert.equal(menu(undefined, undefined), null);
  for (const [quote, chat] of [[true, true], [true, false], [false, true]]) {
    const props = menu(quote, chat);
    assert.ok(!('readFromHere' in props));
    assert.equal(props.onCite, quote || undefined);
    assert.equal(props.onAskInSideChat, chat || undefined);
    assert.equal(props.getShortcutContext, 'shortcut');
  }
  assert.ok(source.includes('speechOffsets:x') && source.includes('speechId:x?o:void 0'));
  assert.ok(source.includes('h=Bx(o,a,i)') && source.includes('ef.isReading(speechId)'));
});

const expandedEntryRenderer = 'g=f?(0,Z.jsx)(Tu,{className:`text-foreground`,text:f,cwd:i.markdownCwd,threadRef:i.threadRef??void 0,skills:i.skills,isStreaming:r,streamingId:n.id,headingLevelOffset:3,onUseArtifactTemplate:i.onUseArtifactTemplate,onImageExpand:i.onImageExpand,lineBreaks:!0}):';

// Runs the route inserted in the built server module with stand-ins for the bundle names it borrows.
function serverRoute() {
  const archive = readArchive(patchedServer);
  const read = name => archive.read(archive.files.find(([p]) => p === name)[1]).toString('utf8');
  const [file] = archive.files.find(([p]) => /^apps\/server\/dist\/server\.mjs$/.test(p));
  const source = read(file);
  const { names } = serverNames(source, specifier => read('apps/server/dist/' + specifier.slice(2)));
  const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true });
  const statement = ast.body.find(n => n.type === 'VariableDeclaration' && n.declarations[0].id.name === 'layerZhThinkingTranslation');
  assert.ok(statement, '找不到翻譯路由');
  const done = value => ({ *[Symbol.iterator]() { return value; } });
  const seen = { generation: null };
  const state = { body: { threadId: 'thread-1', text: 'Read the file.' }, project: { _tag: 'Some', value: { workspaceRoot: '/repo' } } };
  const selection = { instanceId: 'codex', model: 'example' };
  const stand = {
    add: (method, path, handler) => ({ method, path, handler }),
    gen: body => ({ body, pipe(...ops) { this.ops = ops; return this; } }),
    authenticate: scope => done(scope), operateScope: 'operate',
    HttpServerRequest: done({ get json() { return done(state.body); } }),
    catchTags: tags => ({ tags }), toResponse: 'toResponse', orElseSucceed: fallback => ({ fallback }),
    jsonUnsafe: (body, init) => ({ body, init }),
    ThreadManagementService: done({ getThreadRecords: (threadId, kinds) => done({ thread: { projectId: 'project-1', worktreePath: null }, threadId, kinds }) }),
    ProjectStoreV2: done({ get: () => done(state.project) }),
    ServerSettingsService: done({ getSettings: done({ projectSettingsOverrides: {} }) }),
    resolveProjectSettings: (settings, projectId) => ({ settings: { textGenerationModelSelection: projectId === 'project-1' ? selection : null } }),
    TextGeneration: done({ generateTranscriptionPostProcessing: input => { seen.generation = input; return done({ transcription: '讀取檔案。' }); } })
  };
  const context = vm.createContext({ JSON });
  for (const [role, name] of Object.entries(names)) if (role in stand) context[name] = stand[role];
  vm.runInContext(source.slice(statement.start, statement.end) + '\nthis.route = layerZhThinkingTranslation;', context);
  const run = () => { const it = context.route.handler.body(); let step = it.next(); while (!step.done) step = it.next(); return step.value; };
  return { route: context.route, run, seen, state, selection, source };
}

test('翻譯路由用專案的文字產生模型，經內建的語音整理產生譯文', { skip: !fs.existsSync(patchedServer), timeout: 20000 }, () => {
  const { route, run, seen, state, selection, source } = serverRoute();
  assert.equal(route.method, 'POST');
  assert.equal(route.path, '/api/zh-tw/thinking');
  assert.equal(source.split('layerZhThinkingTranslation.pipe(').length - 1, 1, '路由只登錄一次');
  const result = run();
  assert.equal(JSON.stringify(result.body), JSON.stringify({ translation: '讀取檔案。' }));
  assert.equal(result.init.headers['cache-control'], 'no-store');
  assert.equal(seen.generation.modelSelection, selection);
  assert.equal(seen.generation.cwd, '/repo');
  assert.ok(seen.generation.prompt.includes('transcription field'));
  assert.ok(seen.generation.prompt.endsWith('\n' + JSON.stringify('Read the file.')));
  state.project = { _tag: 'None' };
  assert.equal(run().init.status, 404);
  state.body = { threadId: 'thread-1', text: ' ' };
  assert.equal(run().init.status, 400);
  const [tags, fallback] = route.handler.ops;
  assert.equal(JSON.stringify(Object.values(tags.tags)), JSON.stringify(['toResponse', 'toResponse', 'toResponse']));
  assert.equal(fallback.fallback().init.status, 502);
});

function harness(request, indexedDB) {
  const effects = [];
  const context = vm.createContext({
    Promise, Map, Set, Error, JSON, crypto: webcrypto, TextEncoder, indexedDB,
    zhMarkdown: { parse: text => ({ type: 'root', children: [{ type: 'text', position: { start: { offset: 0 }, end: { offset: text.length } } }] }) },
    zhTranslateRequest: request,
    zhThinkingRegistryContext: {},
    $: { useContext: () => null, useSyncExternalStore: (_, snapshot) => snapshot(),
      useState: initial => [initial, () => {}], useReducer: () => [0, () => {}], useEffect: effect => effects.push(effect) },
    Z: { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'response-markdown.inc.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'thinking-client.inc.js'), 'utf8') + '\nthis.component = ZhThinking;', context);
  return {
    render(text, active = false, threadId = 'thread-1') {
      const result = context.component({ text, active, threadId, environmentId: 'env-1', render: t => t });
      while (effects.length) effects.shift()();
      return result;
    },
    async settle() { await vm.runInContext('zhThinkingQueue', context); }
  };
}
function mockIndexedDB(values) {
  let storeReady = false;
  const database = {
    objectStoreNames: { contains: name => storeReady && name === 'translations' },
    createObjectStore(name) {
      if (name !== 'translations') throw Error('Unexpected object store');
      storeReady = true;
    },
    transaction() {
      if (!storeReady) throw Error('Object store has not been created');
      const transaction = {};
      return Object.assign(transaction, {
        objectStore() {
          return {
            get(key) {
              const request = {};
              Promise.resolve().then(() => { request.result = values.get(key); request.onsuccess?.(); });
              return request;
            },
            put(value, key) {
              values.set(key, value);
              Promise.resolve().then(() => transaction.oncomplete?.());
            }
          };
        }
      });
    }
  };
  return {
    open() {
      const request = {};
      Promise.resolve().then(() => {
        request.result = database;
        if (!storeReady) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    }
  };
}
test('Linux 長度調整只刪不會讓前後字詞相連的 @__PURE__ 註記，再補空白', () => {
  const tokens = src => [...acorn.tokenizer(src, { ecmaVersion: 'latest', sourceType: 'module' })].map(t => `${t.type.label}:${t.value ?? ''}`);
  const patched = 'function f(){return/* @__PURE__ */g()}const a=/* @__PURE__ */ new Map,b=x(/* @__PURE__ */h());';
  const size = Buffer.byteLength(patched) - 20;
  const { src, removed } = fitLength(patched, size);
  assert.equal(removed, 2);
  assert.equal(Buffer.byteLength(src), size);
  assert.match(src, /return\/\* @__PURE__ \*\/g\(\)/);
  assert.deepEqual(tokens(src), tokens(patched));
});

test('串流中的思考不呼叫模型；完成後多個顯示位置只翻譯一次，保留原文切換', async () => {
  const calls = [];
  const h = harness(async (...args) => { calls.push(args); return { translation: '先讀取檔案。' }; });
  h.render('Read the file first.', true);
  await h.settle();
  assert.equal(calls.length, 0);
  h.render('Read the file first.');
  h.render('Read the file first.');
  await h.settle();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], [null, 'env-1', 'thread-1', 'Read the file first.']);
  const result = h.render('Read the file first.');
  assert.equal(result.props.children[0], '先讀取檔案。');
  assert.equal(result.props.children[1].props.children[0].props.children, '查看原文');
});
test('成功譯文保存至本機資料庫；重載元件後命中快取且不再呼叫模型', async () => {
  const values = new Map();
  const indexedDB = mockIndexedDB(values);
  let firstCalls = 0;
  const first = harness(async () => { firstCalls++; return { translation: '先讀取檔案。' }; }, indexedDB);
  first.render('Read the file first.');
  await first.settle();
  assert.equal(firstCalls, 1);
  assert.equal(values.size, 1);
  let reloadCalls = 0;
  const reloaded = harness(async () => { reloadCalls++; throw Error('不應再次呼叫模型'); }, indexedDB);
  reloaded.render('Read the file first.');
  await reloaded.settle();
  assert.equal(reloadCalls, 0);
  assert.equal(reloaded.render('Read the file first.').props.children[0], '先讀取檔案。');
});
test('本機資料庫開啟時同步拋錯，仍照常翻譯', async () => {
  let calls = 0;
  const h = harness(async () => { calls++; return { translation: '先讀取檔案。' }; }, { open() { throw Error('storage disabled'); } });
  h.render('Read the file first.');
  await h.settle();
  assert.equal(calls, 1);
  assert.equal(h.render('Read the file first.').props.children[0], '先讀取檔案。');
});
test('不同對話不共用翻譯；純中文不呼叫模型', async () => {
  let calls = 0;
  const h = harness(async () => { calls++; return { translation: '測試' }; });
  h.render('這是中文思考。');
  h.render('Read file.', false, 'thread-1');
  h.render('Read file.', false, 'thread-2');
  await h.settle();
  assert.equal(calls, 2);
});

test('思考摘要的可讀文字以漢字較多時略過，英文較多或同數時翻譯', { timeout: 10000 }, async () => {
  const calls = [];
  const h = harness(async (...args) => { calls.push(args); return { translation: '先檢查 API。' }; });
  for (const text of ['已完成 API 驗證。', '「驗證完成」 OK', '123 😀', 'API 已完成驗證。']) {
    assert.equal(h.render(text, true), text);
    assert.equal(h.render(text), text);
  }
  await h.settle();
  assert.equal(calls.length, 0);
  const translated = ['  1. Inspect the API.', '確認完成。\n\nRead the file.', '中文 AB', 'Inspect the API，接著處理中文。'];
  for (const text of translated) h.render(text);
  await h.settle();
  assert.deepEqual(calls.map(call => call[3]), translated);
});
test('供應商用量錯誤保留原文，不自動重試；可手動重試', async () => {
  let calls = 0;
  const values = new Map();
  const h = harness(async () => { calls++; throw Error('用量已達上限'); }, mockIndexedDB(values));
  h.render('Inspect the source.');
  await h.settle();
  const result = h.render('Inspect the source.');
  await h.settle();
  assert.equal(calls, 1);
  assert.equal(values.size, 0);
  assert.equal(result.props.children[0], 'Inspect the source.');
  const retryButton = result.props.children[1].props.children[0].props.children[2];
  assert.equal(retryButton.props.children, '重試翻譯');
  retryButton.props.onClick({ stopPropagation() {} });
  h.render('Inspect the source.');
  await h.settle();
  assert.equal(calls, 2);
});
test('展開的思考正文進入翻譯元件，並以原 Markdown renderer 顯示譯文', () => {
  const patched = patchExpandedReasoningRenderer(`function o1(){${expandedEntryRenderer}null}`);
  assert.ok(patched.includes('g=f?(n.itemType===`reasoning`?(0,Z.jsx)(ZhThinking,{text:f,active:r,'));
  assert.ok(patched.includes('environmentId:i.threadRef?.environmentId,threadId:i.threadRef?.threadId'));
  assert.ok(patched.includes('render:text=>(0,Z.jsx)(Tu,{className:`text-foreground`,text,'));
  assert.ok(patched.includes('}):(0,Z.jsx)(Tu,{className:`text-foreground`,text:f,'));
});
