const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { translateFile, translateCatalog, createTaiwanTextConverter } = require('./translate');

test('樣板字串沒有完整譯文時保留內層片段；有完整譯文時一併翻譯', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't3zh-translate-test-'));
  try {
    const file = path.join(dir, 'sample.js');
    fs.writeFileSync(file, 'const a = `${x ? `Side chat` : `Subagent`} needs ${n}`;\nconst b = { children: `${x ? `Side chat` : `Subagent`} is ready` };');
    const dict = new Map([['Side chat', '側邊對話'], ['Subagent', '子代理'], ['{0} is ready', '{0}已就緒']]);
    const result = translateFile(file, dict, new Set(), { used: new Set(), edits: 0 });
    assert.match(result, /`\$\{x \? `Side chat` : `Subagent`\} needs \$\{n\}`/);
    assert.match(result, /`\$\{x \? `側邊對話` : `子代理`\}已就緒`/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('請求的 input.title 保留原文，畫面標題仍可翻譯', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't3zh-translate-test-'));
  try {
    const file = path.join(dir, 'sample.js');
    fs.writeFileSync(file, 'send({input:{title:`Side chat`}}); render({title:`Side chat`});');
    const result = translateFile(file, new Map([['Side chat', '側邊對話']]), new Set(), { used: new Set(), edits: 0 });
    assert.equal(result, 'send({input:{title:`Side chat`}}); render({title:`側邊對話`});');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('介面詞庫保留官方雜湊鍵、富文字結構和變數，優先採用專案譯文', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't3zh-translate-test-'));
  try {
    const english = path.join(dir, 'en.js');
    const chinese = path.join(dir, 'zh.js');
    fs.writeFileSync(english, 'const label = "Manual", catalog = { a: "Settings", b: label, c: ["In ", {i:1,k:"_gt_value_1",v:"v"}] }; export { catalog as default, label as b };');
    fs.writeFileSync(chinese, 'const label = "手动", catalog = { a: "设置", b: label, c: ["计算机上的", {i:1,k:"_gt_value_1",v:"v"}, "会话"] }; export { catalog as default, label as b };');
    const dict = new Map([['Settings', '設定'], ['Manual', '手動']]);
    const result = translateCatalog(english, chinese, dict, { used: new Set(), edits: 0 });
    assert.equal(result, 'const label = "手動", catalog = { a: "設定", b: "手動", c: ["電腦上的", {i:1,k:"_gt_value_1",v:"v"}, "對話"] }; export { catalog as default, label as b };');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('簡轉繁不把跨詞的字誤認成成語或罕用詞', () => {
  const convert = createTaiwanTextConverter();
  for (const [source, expected] of [
    [' 个中有 ', ' 個中有 '],
    [' 个中 ', ' 個中 '],
    [' 个旧版本', ' 個舊版本'],
    ['提交并推送到默认分支？', '提交並推送到預設分支？'],
    ['保存并发送 (', '儲存並傳送 ('],
    ['跳过压缩并发送此消息', '跳過壓縮並傳送此訊息'],
    ['自动合并（压缩合并）', '自動合併（壓縮合併）'],
    ['压缩并合并', '壓縮並合併'],
    ['显示表格', '顯示表格'],
    ['。这只会保存更新通道。', '。這只會儲存更新管道。'],
    [' 天后过期', ' 天後過期'],
    ['切换发行版', '切換發行版'],
    ['请再次执行复制操作。', '請再次執行複製操作。'],
    ['在 PR 上回复', '在 PR 上回覆'],
    ['此系统环境下', '此系統環境下'],
  ]) assert.equal(convert(source), expected);
});

test('官方中文用詞換成本專案的臺灣說法，一詞多義依上下文區分', () => {
  const convert = createTaiwanTextConverter();
  for (const [source, expected] of [
    ['在另一台机器的后台运行', '在另一台電腦的背景執行'],
    ['请先变基或合并。', '請先 rebase 或合併。'],
    ['无法通过中继访问环境。', '無法透過中繼存取環境。'],
    ['其要求的检查已通过，', '其要求的檢查已通過，'],
    ['并占用主机名额', '並佔用主機名額'],
    ['证书主机名不匹配', '憑證主機名稱不匹配'],
    ['或退出 T3 Connect 后重新登录', '或登出 T3 Connect 後重新登入'],
    ['请先退出浏览器', '請先結束瀏覽器'],
    ['连接配置 ', '連線設定檔 '],
    ['这会把该 pull request 的代码放到新的工作树中', '這會把該 pull request 的程式碼放到新的工作樹中'],
    [' 的代码', ' 的驗證碼'],
    ['未配置用量来源。', '未設定用量來源。'],
    ['系统托盘', '系統匣'],
    ['检查提供商的状态', '檢查供應商的狀態'],
    ['跳过代码块', '跳過程式碼區塊'],
    ['全宽', '滿版'],
    ['完整', '完整'],
    [' 字体', '名稱'],
    ['排版 字体 字号', '排版 字型 字型大小'],
    ['使用相同的 token)', '使用相同的 權杖)'],
    ['上撤销此会话？', '上撤銷這個登入連線？'],
    ['批准该代码', '核准該驗證碼'],
    [' 个 token', ' 個權杖'],
    [' token)', ' 個權杖)'],
    [' token', ' 權杖'],
    ['检查 tokenizer 与 token_count', '檢查 tokenizer 與 token_count'],
    ['已使用 12 个 token。', '已使用 12 個權杖。'],
    ['“', '「'],
    ['”', '」'],
    ['使用 `simlock --gateway token create`', '使用 `simlock --gateway token create`'],
    ['使用 `/会话/个中` 或 https://example.com/会话', '使用 `/会话/个中` 或 https://example.com/会话'],
  ]) assert.equal(convert(source), expected);
});

const patchedServer = process.env.T3_ZH_TEST_SERVER_ASAR ?? path.join(__dirname, '../builds/0.1.18/zh-release/server.asar');
test('語音設定以臺灣繁中顯示語言名稱，其他語系仍使用原本的名稱', { skip: !fs.existsSync(patchedServer) }, () => {
  const { readArchive } = require('./asarRewrite');
  const archive = readArchive(patchedServer);
  const [, entry] = archive.files.find(([p]) => /\/VoiceInputSetup-[\w-]{8}\.js$/.test(p));
  const source = archive.read(entry).toString();
  const expression = source.match(/new Intl\.DisplayNames\(\[[^\]]+\],\{type:`language`\}\)/)[0];
  for (const t of ['zh', 'en', 'ja']) {
    const labels = require('node:vm').runInNewContext(expression, { Intl, t });
    const expected = new Intl.DisplayNames([t === 'zh' ? 'zh-TW' : t], { type: 'language' });
    assert.equal(labels.of('en'), expected.of('en'));
    assert.equal(labels.of('ja'), expected.of('ja'));
  }
});

test('沒有核對過的跨詞誤配會停住並指出文字', () => {
  const convert = createTaiwanTextConverter();
  assert.throws(() => convert('旧表格'), /誤配詞語：「旧表格」轉成「舊錶格」/);
});

test('只改官方中文詞庫，其他語言即使和專案譯詞撞字也保留原文', async () => {
  const asar = require('@electron/asar');
  const { execFileSync } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't3zh-catalog-test-'));
  try {
    const source = path.join(dir, 'source'), prefix = 'apps/server/dist/client/assets/';
    const assets = path.join(source, prefix), dict = path.join(dir, 'dict');
    fs.mkdirSync(assets, { recursive: true });
    fs.mkdirSync(dict);
    fs.writeFileSync(path.join(dict, '01.json'), JSON.stringify({ Agent: '代理' }));
    const catalog = text => 'var a=`' + text + '`,b={abcdef0123456789:a};export{b as default,a as abcdef0123456789};';
    for (const lang of ['en', 'zh', 'pl', 'pt-BR']) {
      fs.writeFileSync(path.join(assets, lang + '-12345678.js'), catalog(lang === 'zh' ? '智能体' : 'Agent'));
    }
    fs.writeFileSync(path.join(assets, 'en-abcdefgh.js'), 'var e=`Agent`;export{e as default};');
    fs.writeFileSync(path.join(assets, 'ui-abcd1234.js'), 'render({children:`Agent`})');
    const input = path.join(dir, 'original.asar'), output = path.join(dir, 'patched.asar');
    await asar.createPackage(source, input);
    execFileSync(process.execPath, [path.join(__dirname, 'apply.js'), input, output, dict]);
    const read = name => asar.extractFile(output, path.normalize(prefix + name + '.js')).toString();
    assert.match(read('zh-12345678'), /代理/);
    for (const lang of ['en', 'pl', 'pt-BR']) assert.equal(read(lang + '-12345678'), catalog('Agent'), lang);
    assert.equal(read('en-abcdefgh'), 'var e=`Agent`;export{e as default};');
    assert.match(read('ui-abcd1234'), /代理/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
