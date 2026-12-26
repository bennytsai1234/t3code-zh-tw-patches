const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { TextEncoder } = require('node:util');
const { bundleMarkdownParser } = require('./markdownParser.cjs');
// The bundled parser exactly as the patch ships it.
const bundledParser = (() => {
  const context = vm.createContext({});
  vm.runInContext(bundleMarkdownParser(), context);
  return vm.runInContext('zhMarkdown.parse', context);
})();

test('內附解析器：中文標點後的粗體及斜體保留必要邊界空白', { timeout: 10000 }, () => {
  const h = harness(async () => {}, bundledParser);
  for (const delimiter of ['**', '*', '_', '__', '~~']) {
    const original = `Read ${delimiter}Done.${delimiter} Next.`;
    const prepared = h.prepare(original);
    const translation = prepared.input.replace(/Read\s*/, '請閱讀').replace('Done.', '完成。').replace(/\s*Next\./, '接著處理。');
    assert.equal(prepared.restore(translation), `請閱讀 ${delimiter}完成。${delimiter} 接著處理。`);
  }
});

test('內附解析器：遺失粗體標記仍拒絕譯文', { timeout: 10000 }, () => {
  const prepared = harness(async () => {}, bundledParser).prepare('**Done.** Next.');
  const translation = prepared.input.replace('Done.', '完成。').replace('Next.', '接著處理。');
  assert.throws(() => prepared.restore(translation.replace(/⟦T3ZH0X\d+⟧/, '')), /未保留回覆格式/);
});

test('表格分隔符共用標記，保留表格、對話連結與行內程式碼', () => {
  const original = [
    'Read [the task](t3-thread://v2/demo/thread).',
    '',
    '| Item | Before | After |',
    '| --- | --- | --- |',
    '| Link | Use `old` | Open `new` |',
    '| Timer | Always active | Wait for input |',
    '',
    'Run the checks.'
  ].join('\n');
  const prepared = harness(async () => {}, bundledParser).prepare(original);
  assert.equal(prepared.input.match(/⟦T3ZH0X\d+⟧/g).length, 16);
  assert.match(prepared.input, /Item⟦T3ZH0X\d+⟧Before⟦T3ZH0X\d+⟧After⟦T3ZH0X\d+⟧Link/);
  const translations = [
    ['Read ', '閱讀'], ['the task', '任務'], ['Item', '項目'], ['Before', '調整前'], ['After', '調整後'],
    ['Link', '連結'], ['Use ', '使用'], ['Open ', '開啟'], ['Timer', '計時器'],
    ['Always active', '持續計時'], ['Wait for input', '等待操作'], ['Run the checks.', '執行檢查。']
  ];
  const translate = value => translations.reduce((result, [from, to]) => result.replace(from, to), value);
  const reply = translate(prepared.input);
  assert.equal(prepared.restore(reply), translate(original));
  assert.throws(() => prepared.restore(reply.replace('持續計時', '持續 | 計時')), /未保留回覆格式/);
});

const source = '# Read the report\n\nUse `npm test` and [manual](https://example.com).\n\n```js\nconsole.log("secret");\n```\n\nOpen src/app.js.';
function fixtureTree(value) {
  function text(fragment, from = 0) {
    const start = value.indexOf(fragment, from);
    if (start < 0) throw Error(`Fixture text not found: ${fragment}`);
    return { type: 'text', position: { start: { offset: start }, end: { offset: start + fragment.length } } };
  }
  const translated = value.includes('閱讀報告');
  return { type: 'root', children: [
    { type: 'heading', depth: 1, children: [text(translated ? '閱讀報告' : 'Read the report')] },
    { type: 'paragraph', children: [
      text(translated ? '使用 ' : 'Use '), { type: 'inlineCode', value: 'npm test' },
      text(translated ? ' 和 ' : ' and '),
      { type: 'link', url: 'https://example.com', title: null, children: [text(translated ? '手冊' : 'manual')] },
      text('.', value.indexOf('https://example.com') + 'https://example.com'.length)
    ] },
    { type: 'code', lang: 'js', meta: null, value: 'console.log("secret");' },
    { type: 'paragraph', children: [text(translated ? '開啟 src/app.js.' : 'Open src/app.js.')] }
  ] };
}
function harness(request, parser = fixtureTree, indexedDB) {
  const effects = [];
  let original = false;
  let reading = null;
  const context = vm.createContext({
    Promise, Map, Set, Error, JSON, crypto: webcrypto, TextEncoder, indexedDB,
    zhMarkdown: { parse: parser }, zhTranslateRequest: request, zhThinkingRegistryContext: {},
    ef: { subscribe: () => () => {}, isReading: id => reading === id },
    $: {
      useContext: () => null,
      useSyncExternalStore: (_, snapshot) => snapshot(),
      useState: () => [original, update => { original = typeof update === 'function' ? update(original) : update; }],
      useReducer: () => [0, () => {}],
      useEffect: effect => effects.push(effect)
    },
    Z: { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) }
  });
  const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
  vm.runInContext(read('response-markdown.inc.js') + '\n' + read('thinking-client.inc.js') + '\nthis.component = ZhThinking; this.prepare = zhPrepareResponse;', context);
  return {
    setReading(id) { reading = id; },
    startAt(locate, sourceText, node) {
      // The same selection the timeline passes to the read-aloud player.
      return context.zhReadFromHere(locate, 'message', sourceText, node, 3);
    },
    render(text, active = false, kind = 'response', speechId) {
      const result = context.component({ text, active, kind, speechId, threadId: 'thread-1', environmentId: 'env-1', render: t => t });
      while (effects.length) effects.shift()();
      return result;
    },
    prepare: context.prepare,
    async settle() { await vm.runInContext('zhThinkingQueue', context); }
  };
}
function translated(input) {
  return input.replace('Read the report', '閱讀報告').replace('Use ', '使用 ')
    .replace(' and ', ' 和 ').replace('manual', '手冊').replace('Open ', '開啟 ');
}
function mockIndexedDB(values) {
  let ready = false;
  const db = {
    objectStoreNames: { contains: () => ready },
    createObjectStore() { ready = true; },
    transaction() {
      const transaction = {};
      transaction.objectStore = () => ({
        get(key) { const request = {}; Promise.resolve().then(() => { request.result = values.get(key); request.onsuccess?.(); }); return request; },
        put(value, key) { values.set(key, value); Promise.resolve().then(() => transaction.oncomplete?.()); }
      });
      return transaction;
    }
  };
  return { open() { const request = {}; Promise.resolve().then(() => { request.result = db; if (!ready) request.onupgradeneeded?.(); request.onsuccess?.(); }); return request; } };
}

test('回覆完成後才翻譯正文，保護程式碼、連結和路徑，並可切回原文', async () => {
  const calls = [];
  const h = harness(async (...args) => { calls.push(args); return { translation: translated(args[3]) }; });
  h.render(source, true);
  await h.settle();
  assert.equal(calls.length, 0);
  h.render(source);
  h.render(source);
  await h.settle();
  assert.equal(calls.length, 1);
  for (const protectedValue of ['npm test', 'console.log("secret");', 'https://example.com', 'src/app.js']) {
    assert.equal(calls[0][3].includes(protectedValue), false);
  }
  const result = h.render(source);
  assert.equal(result.props.children[0], source.replace('Read the report', '閱讀報告').replace('Use ', '使用 ').replace(' and ', ' 和 ').replace('manual', '手冊').replace('Open ', '開啟 '));
  const toggle = result.props.children[1].props.children[0];
  assert.equal(toggle.props.children, '查看原文');
  toggle.props.onClick({ stopPropagation() {} });
  assert.equal(h.render(source).props.children[0], source);
});

test('朗讀與點選跳段使用同一份原文，結束後恢復每則回覆的顯示選擇', async () => {
  const english = 'The first paragraph has a detailed explanation of the next steps.\n\nRead this paragraph next.';
  let calls = 0;
  const h = harness(async (...args) => {
    calls++;
    return { translation: args[3].replace(english.split('\n')[0], '第一段說明步驟。').replace('Read this paragraph next.', '接著讀這一段。') };
  }, bundledParser);
  const response = id => h.render(english, false, 'response', id);
  response('one');
  await h.settle();
  const chinese = response('one').props.children[0];
  assert.ok(chinese.includes('接著讀這一段。'));
  h.setReading('one');
  assert.equal(response('one'), english);
  assert.equal(response('two').props.children[0], chinese);
  h.setReading(null);
  assert.equal(response('one').props.children[0], chinese);
  response('one').props.children[1].props.children[0].props.onClick({ stopPropagation() {} });
  h.setReading('one');
  assert.equal(response('one'), english);
  h.setReading(null);
  assert.equal(response('one').props.children[0], english);
  assert.equal(calls, 1);
});

test('朗讀或暫停期間才完成的譯文等朗讀結束才顯示', async () => {
  let finish;
  const h = harness(async (...args) => {
    await new Promise(resolve => { finish = resolve; });
    return { translation: translated(args[3]) };
  });
  const render = () => h.render(source, false, 'response', 'message');
  h.setReading('message');
  assert.equal(render(), source);
  await new Promise(resolve => setImmediate(resolve));
  finish();
  await h.settle();
  assert.equal(render(), source);
  h.setReading(null);
  assert.equal(render().props.children[0], translated(source));
});

test('播放前選取譯文「從這裡朗讀」對準原文同一行，選取原文則保留字詞位置', async () => {
  for (const lineBreak of ['\n', '\r\n']) {
    const english = ['The first paragraph has a detailed explanation of the next steps.', '', 'Read this paragraph next.'].join(lineBreak);
    const chinese = ['第一段說明步驟。', '', '接著讀這一段。'].join(lineBreak);
    const h = harness(async (...args) => ({
      translation: args[3].replace(english.split(lineBreak)[0], '第一段說明步驟。').replace('Read this paragraph next.', '接著讀這一段。')
    }), bundledParser);
    const render = () => h.render(english, false, 'response', 'message');
    render();
    await h.settle();
    const wrapper = {}, node = { parentNode: { parentNode: wrapper } };
    const translated = render();
    translated.props.ref(wrapper);
    const locate = (id, markdown, target, offset) => {
      assert.equal(id, 'message');
      assert.equal(target, node);
      assert.equal(offset, 3);
      return markdown === chinese ? chinese.indexOf('讀這一段') : english.indexOf('paragraph next');
    };
    assert.equal(h.startAt(locate, english, node), english.indexOf('Read this'));
    assert.equal(h.startAt(() => 2, english, node), 0);
    assert.equal(h.startAt(() => null, english, node), null);
    translated.props.children[1].props.children[0].props.onClick({ stopPropagation() {} });
    render().props.ref(wrapper);
    assert.equal(h.startAt(locate, english, node), english.indexOf('paragraph next'));
  }
});

test('譯文破壞受保護格式時保留原文，不快取或自動重試，可手動重試', async () => {
  const values = new Map();
  let calls = 0;
  const h = harness(async (...args) => { calls++; return { translation: translated(args[3]).replace(/⟦T3ZH0X\d+⟧/, '') }; }, fixtureTree, mockIndexedDB(values));
  h.render(source);
  await h.settle();
  const result = h.render(source);
  await h.settle();
  assert.equal(calls, 1);
  assert.equal(values.size, 0);
  assert.equal(result.props.children[0], source);
  const retry = result.props.children[1].props.children[0].props.children[2];
  retry.props.onClick({ stopPropagation() {} });
  h.render(source);
  await h.settle();
  assert.equal(calls, 2);
});

test('成功的正文譯文重新載入時從本機快取取出', async () => {
  const values = new Map(), db = mockIndexedDB(values);
  let calls = 0;
  const first = harness(async (...args) => { calls++; return { translation: translated(args[3]) }; }, fixtureTree, db);
  first.render(source);
  await first.settle();
  const second = harness(async () => { calls++; throw Error('不應再次翻譯'); }, fixtureTree, db);
  second.render(source);
  await second.settle();
  assert.equal(calls, 1);
  assert.equal(second.render(source).props.children[0], first.render(source).props.children[0]);
});

test('只有程式碼的回覆不呼叫翻譯模型', async () => {
  let calls = 0;
  const h = harness(async () => { calls++; }, () => ({ type: 'root', children: [{ type: 'code', value: 'const name = "English";' }] }));
  const code = '```js\nconst name = "English";\n```';
  assert.equal(h.render(code), code);
  await h.settle();
  assert.equal(calls, 0);
});

test('正文的可讀文字以漢字較多時略過，英文較多或同數時翻譯', { timeout: 10000 }, async () => {
  const parser = value => ({ type: 'root', children: [{ type: 'text', position: { start: { offset: 0 }, end: { offset: value.length } } }] });
  const calls = [];
  const h = harness(async (...args) => { calls.push(args); return { translation: args[3] }; }, parser);
  for (const text of ['已完成 API 驗證。', '123 😀', '日本語資料', 'API 已完成驗證。', '𠮷字 A']) {
    assert.equal(h.render(text, true), text);
    assert.equal(h.render(text), text);
  }
  await h.settle();
  assert.equal(calls.length, 0);
  const translated = ['  1. Read the API.', '確認完成。\n\nRead the file.', '中文 AB', '𠮷 A', 'Read the API，接著處理中文。'];
  for (const text of translated) h.render(text);
  await h.settle();
  assert.equal(calls.length, translated.length);
});

test('思考與回覆翻譯含假名的日文，保留程式碼和連結並可切回原文', async () => {
  const source = '日本語の[説明](https://example.com/ガイド)を読んで、`確認()`を実行します。';
  const expected = '閱讀日文[說明](https://example.com/ガイド)，然後執行`確認()`。';
  const protectedSample = '請查看 `カタカナ()`、/資料/ガイド.txt 和 [說明](https://example.com/ガイド)。';
  const calls = [];
  const h = harness(async (...args) => {
    const input = args[3];
    calls.push(input);
    return { translation: input.replace('日本語の', '閱讀日文').replace('説明', '說明')
      .replace('を読んで、', '，然後執行').replace('を実行します。', '。') };
  }, bundledParser);

  for (const sample of ['日本語の説明 API', 'テスト結果', 'ﾃｽﾄ結果']) {
    assert.equal(h.prepare(sample).needsTranslation, true, sample);
  }
  assert.equal(h.prepare(protectedSample).needsTranslation, false);

  for (const kind of ['thinking', 'response']) {
    assert.equal(h.render(source, true, kind), source);
    assert.equal(h.render(protectedSample, false, kind), protectedSample);
  }
  await h.settle();
  assert.equal(calls.length, 0);
  for (const kind of ['thinking', 'response']) h.render(source, false, kind);
  await h.settle();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].includes('https://example.com/ガイド'), false);
  assert.equal(calls[1].includes('確認()'), false);
  for (const kind of ['thinking', 'response']) {
    const result = h.render(source, false, kind);
    assert.equal(result.props.children[0], expected);
    const toggle = result.props.children[1].props.children[0];
    assert.equal(toggle.props.children, '查看原文');
    toggle.props.onClick({ stopPropagation() {} });
    assert.equal(h.render(source, false, kind).props.children[0], source);
    toggle.props.onClick({ stopPropagation() {} });
  }
});

test('判定排除受保護的路徑、網址與程式碼', () => {
  const textNode = (start, end) => ({ type: 'text', position: { start: { offset: start }, end: { offset: end } } });
  const plain = value => ({ type: 'root', children: [textNode(0, value.length)] });
  const h = harness(async () => {}, plain);
  for (const prefix of ['https://example.com ', 'C:\\Project\\app.js ']) {
    assert.equal(h.prepare(prefix + '已完成 API 驗證。').needsTranslation, false);
    assert.equal(h.prepare(prefix + 'Read the report.').needsTranslation, true);
  }
  assert.equal(h.prepare('/資料/報告.txt Read the report.').needsTranslation, true);
  const codeWithChinese = 'Read the report.\n\n```js\n// 註解\n```';
  const codeStart = codeWithChinese.indexOf('```');
  const protectedCode = harness(async () => {}, () => ({ type: 'root', children: [
    textNode(0, codeStart), { type: 'code', value: '// 註解' }
  ] }));
  assert.equal(protectedCode.prepare(codeWithChinese).needsTranslation, true);
  const source = '```js\nconst English = true;\n```\n\n已完成 API 驗證。';
  const from = source.indexOf('已完成');
  const codeFirst = harness(async () => {}, value => ({ type: 'root', children: [
    { type: 'code', value: 'const English = true;' }, textNode(from, value.length)
  ] }));
  assert.equal(codeFirst.prepare(source).needsTranslation, false);
});

test('內附解析器：思考與回覆忽略程式碼、路徑及網址中的漢字，連結文字仍參與判斷', { timeout: 10000 }, async () => {
  const calls = [];
  const h = harness(async (...args) => { calls.push(args); return { translation: args[3] }; }, bundledParser);
  const samples = [
    'Read the file at /資料/報告.txt.',
    'Read https://example.com/資料 for details.',
    'Read the file `資料`.',
    'Read the file.\n\n```js\n// 中文註解\n```',
    'Read the [manual](https://example.com/資料).'
  ];
  for (const kind of ['thinking', 'response']) {
    for (const sample of samples) {
      let prepared;
      try { prepared = h.prepare(sample); } catch (error) { throw Error(`解析失敗：${sample}`, { cause: error }); }
      assert.equal(prepared.needsTranslation, true, sample);
      h.render(sample, false, kind);
    }
  }
  await h.settle();
  assert.equal(calls.length, samples.length * 2);
  const chineseLabel = 'See [操作說明](https://example.com/docs).';
  for (const kind of ['thinking', 'response']) assert.equal(h.render(chineseLabel, false, kind), chineseLabel);
  await h.settle();
  assert.equal(calls.length, samples.length * 2);
  const bareUrl = h.prepare('Read https://example.com/資料 for details.');
  assert.equal(bareUrl.restore(bareUrl.input.replace('Read ', '請讀取 ').replace(' for details.', ' 查看詳情。')), '請讀取 https://example.com/資料 查看詳情。');
});

test('真實模型依中文語序調換同一段內的程式碼時，仍還原正確內容', () => {
  const original = '# Status\n\nRead the [manual](https://example.com/docs), then run `npm test` in `src/app.js`.\n\n```js\nconsole.log("Hello");\n```';
  function parser(value) {
    const isOriginal = value === original;
    const leaf = (fragment, from = 0) => {
      const start = value.indexOf(fragment, from);
      assert.notEqual(start, -1);
      return { type: 'text', position: { start: { offset: start }, end: { offset: start + fragment.length } } };
    };
    const link = { type: 'link', url: 'https://example.com/docs', title: null, children: isOriginal ? [leaf('manual')] : [] };
    const command = { type: 'inlineCode', value: 'npm test' };
    const file = { type: 'inlineCode', value: 'src/app.js' };
    return { type: 'root', children: [
      { type: 'heading', depth: 1, children: isOriginal ? [leaf('Status')] : [] },
      { type: 'paragraph', children: isOriginal ? [leaf('Read the '), link, leaf(', then run '), command, leaf(' in '), file, leaf('.', value.indexOf('`src/app.js`') + '`src/app.js`'.length)] : [link, file, command] },
      { type: 'code', lang: 'js', meta: null, value: 'console.log("Hello");' }
    ] };
  }
  const prepared = harness(async () => {}, parser).prepare(original);
  assert.equal(prepared.input, '⟦T3ZH0X0⟧Status⟦T3ZH0X1⟧Read the ⟦T3ZH0X2⟧manual⟦T3ZH0X3⟧, then run ⟦T3ZH0X4⟧ in ⟦T3ZH0X5⟧.⟦T3ZH0X6⟧');
  const modelReply = '⟦T3ZH0X0⟧狀態⟦T3ZH0X1⟧閱讀⟦T3ZH0X2⟧手冊⟦T3ZH0X3⟧，然後在⟦T3ZH0X5⟧中執行⟦T3ZH0X4⟧。⟦T3ZH0X6⟧';
  assert.equal(prepared.restore(modelReply), '# 狀態\n\n閱讀[手冊](https://example.com/docs)，然後在`src/app.js`中執行`npm test`。\n\n```js\nconsole.log("Hello");\n```');
});

test('程式碼被移到不同區塊時拒絕譯文', () => {
  const original = '# Title\n\nUse `npm test`.';
  function parser(value) {
    const headingHasCode = value.slice(0, value.indexOf('\n\n')).includes('`npm test`');
    const code = { type: 'inlineCode', value: 'npm test' };
    const leaf = (start, end) => ({ type: 'text', position: { start: { offset: start }, end: { offset: end } } });
    return { type: 'root', children: [
      { type: 'heading', depth: 1, children: headingHasCode ? [code] : value === original ? [leaf(2, 7)] : [] },
      { type: 'paragraph', children: headingHasCode ? [] : value === original ? [leaf(9, 13), code, leaf(original.length - 1, original.length)] : [code] }
    ] };
  }
  const prepared = harness(async () => {}, parser).prepare(original);
  assert.equal(prepared.input, '⟦T3ZH0X0⟧Title⟦T3ZH0X1⟧Use ⟦T3ZH0X2⟧.');
  assert.throws(() => prepared.restore('⟦T3ZH0X0⟧標題⟦T3ZH0X2⟧⟦T3ZH0X1⟧使用。'), /未保留回覆格式/);
});

test('段尾行內程式碼可按中文語序移動，後面的空白行維持原位', () => {
  const original = 'Run `npm test` in `src/app.js`\n\nDone.';
  const point = (start, end) => ({ start: { offset: start }, end: { offset: end } });
  function parser(value) {
    const isOriginal = value === original;
    const code = name => {
      const start = value.indexOf('`' + name + '`');
      return { type: 'inlineCode', value: name, position: point(start, start + name.length + 2) };
    };
    if (!isOriginal) return { type: 'root', children: [
      { type: 'paragraph', children: [code('src/app.js'), code('npm test')] },
      { type: 'paragraph', children: [] }
    ] };
    const textNode = (start, end) => ({ type: 'text', position: point(start, end) });
    const command = code('npm test'), file = code('src/app.js');
    const endOfFirstParagraph = file.position.end.offset;
    return { type: 'root', position: point(0, value.length), children: [
      { type: 'paragraph', position: point(0, endOfFirstParagraph), children: [
        textNode(0, command.position.start.offset), command,
        textNode(command.position.end.offset, file.position.start.offset), file
      ] },
      { type: 'paragraph', position: point(endOfFirstParagraph + 2, value.length), children: [textNode(endOfFirstParagraph + 2, value.length)] }
    ] };
  }
  const prepared = harness(async () => {}, parser).prepare(original);
  assert.equal(prepared.input, 'Run ⟦T3ZH0X0⟧ in ⟦T3ZH0X1⟧⟦T3ZH0X2⟧Done.');
  assert.equal(prepared.restore('在⟦T3ZH0X1⟧執行⟦T3ZH0X0⟧⟦T3ZH0X2⟧完成。'), '在`src/app.js`執行`npm test`\n\n完成。');
});

test('Unicode 路徑及含空格的 Windows 路徑以完整片段保護及還原', () => {
  const parser = value => ({ type: 'root', children: [{ type: 'paragraph', children: [
    { type: 'text', position: { start: { offset: 0 }, end: { offset: value.length } } }
  ] }] });
  for (const file of ['/資料/報告.txt', '資料/報告.txt', '"C:\\Users\\benny\\My Project\\src\\app.js"', 'C:\\Users\\benny\\My Long Project\\src\\my file.txt']) {
    const original = `Open ${file} and continue.`;
    const prepared = harness(async () => {}, parser).prepare(original);
    assert.equal(prepared.input, 'Open ⟦T3ZH0X0⟧ and continue.');
    assert.equal(prepared.restore('開啟 ⟦T3ZH0X0⟧，然後繼續。'), `開啟 ${file}，然後繼續。`);
  }
});

test('內附解析器：T3 自訂標記與數學公式整段保留，不送翻', { timeout: 10000 }, () => {
  const kept = [':codex-followup[Run again]{prompt="Rebuild now"}', '$a b$', '$$x^2$$', '::artifact-template{name="report"}'];
  const original = `Done. ${kept[0]} Then check ${kept[1]} and ${kept[2]}.\n\n${kept[3]}`;
  const prepared = harness(async () => {}, bundledParser).prepare(original);
  for (const value of kept) assert.equal(prepared.input.includes(value), false, value);
  const translation = prepared.input.replace('Done. ', '完成。').replace(' Then check ', '接著檢查 ').replace(' and ', ' 和 ');
  assert.equal(prepared.restore(translation), `完成。${kept[0]}接著檢查 ${kept[1]} 和 ${kept[2]}.\n\n${kept[3]}`);
  for (const amount of ['It costs $5 and $10.']) assert.equal(harness(async () => {}, bundledParser).prepare(amount).input, amount);
});
