const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const asar = require('@electron/asar');
const { renameModules } = require('./renameClient.cjs');
const { readArchive, writeArchive } = require('./asarRewrite');

const sample = text => new Map(Object.entries({
  'index.html': '<script type="module" src="/assets/main-AAAAAAAA.js"></script>',
  '.vite/manifest.json': '{"main":{"file":"assets/main-AAAAAAAA.js","imports":["_zh-B_-BBBB-.js"]},"_zh-B_-BBBB-.js":{"file":"assets/zh-B_-BBBB-.js"}}',
  'assets/main-AAAAAAAA.js': 'import{a}from"./_chat.$id-CCCCCCCC.js";const d=["assets/zh-B_-BBBB-.js"];import(`./zh-B_-BBBB-.js`);',
  'assets/_chat.$id-CCCCCCCC.js': 'import"./main-AAAAAAAA.js";export const a=1;',
  'assets/zh-B_-BBBB-.js': text,
  'assets/style-DDDDDDDD.css': 'a{}',
  'favicon.ico': 'x'
}).map(([p, v]) => [p, Buffer.from(v)]));
const apply = files => {
  const { renames, edits } = renameModules(files);
  return new Map([...files].map(([p, buf]) => [renames.get(p) ?? p, (edits.get(p) ?? buf).toString()]));
};

test('改了譯文，所有網頁模組都換新檔名，引用全部對得上', () => {
  const before = sample('倉庫'), first = apply(before), second = apply(sample('儲存庫'));
  for (const out of [first, second]) {
    const text = [...out.values()].join('\n');
    for (const old of ['AAAAAAAA', 'B_-BBBB-', 'CCCCCCCC']) assert.ok(!text.includes(old) && ![...out.keys()].some(p => p.includes(old)));
    const refs = [...text.matchAll(/[\w.$-]+-[\w-]{8}\.js/g)].map(m => 'assets/' + m[0]);
    assert.equal(refs.length, 9);
    for (const ref of refs) assert.ok(out.has(ref) || out.has(ref.replace('assets/_', 'assets/')), ref);
    assert.ok(out.has('assets/style-DDDDDDDD.css') && out.has('favicon.ico'));
  }
  assert.equal([...first.keys()].filter(p => p.endsWith('.js') && second.has(p)).length, 0);
  assert.deepEqual(apply(sample('倉庫')), first, '內容相同時檔名固定');
});

test('換不到的引用會停住', () => {
  const files = sample('x');
  files.set('assets/main-AAAAAAAA.js', Buffer.from('load("other-AAAAAAAA.js")'));
  assert.throws(() => renameModules(files), /沒換到/);
});

test('程式包改名後內容、順序與未改的檔案都保留', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't3zh-rename-'));
  try {
    fs.mkdirSync(path.join(dir, 'in/a'), { recursive: true });
    for (const [p, v] of [['a/one.js', 'one'], ['a/two.js', 'two'], ['z.txt', 'z']]) fs.writeFileSync(path.join(dir, 'in', p), v);
    const from = path.join(dir, 'in.asar'), to = path.join(dir, 'out.asar');
    await asar.createPackage(path.join(dir, 'in'), from);
    writeArchive(from, to, new Map([['a/one.js', Buffer.from('uno!')]]), new Map([['a/one.js', 'a/new.js']]));
    const out = readArchive(to);
    assert.deepEqual(out.files.map(([p, e]) => [p, out.read(e).toString()]), [['a/new.js', 'uno!'], ['a/two.js', 'two'], ['z.txt', 'z']]);
    assert.throws(() => writeArchive(from, to, new Map(), new Map([['a/none.js', 'a/x.js']])), /not in archive/);
    assert.throws(() => writeArchive(from, to, new Map(), new Map([['a/one.js', 'a/two.js']])), /already in archive/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Linux 前端包含 Windows 清單中另存的字型與文件資源，缺少或損壞時停止', async () => {
  const { readClientFiles } = require('./asarRewrite');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't3zh-client-files-'));
  try {
    const source = path.join(dir, 'source'), archive = path.join(dir, 'server.asar');
    const prefix = 'apps/server/dist/client', assets = path.join(source, prefix, 'assets');
    fs.mkdirSync(assets, { recursive: true });
    fs.writeFileSync(path.join(source, prefix, 'index.html'), 'client');
    fs.writeFileSync(path.join(source, 'server.mjs'), 'server');
    const font = Buffer.from([0, 255, 3, 128]);
    fs.writeFileSync(path.join(assets, 'font.zst'), font);
    fs.writeFileSync(path.join(assets, 'doc.wasm'), 'document');
    await asar.createPackageWithOptions(source, archive, { unpack: '*.{zst,wasm}' });
    const unpacked = path.join(archive + '.unpacked', prefix, 'assets');
    fs.writeFileSync(path.join(unpacked, 'extra.txt'), 'not in archive');
    const files = readClientFiles(archive);
    assert.deepEqual([...files.keys()].sort(), ['assets/doc.wasm', 'assets/font.zst', 'index.html']);
    assert.deepEqual(files.get('assets/font.zst'), font);
    assert.equal(files.get('assets/doc.wasm').toString(), 'document');
    assert.equal(files.get('index.html').toString(), 'client');
    fs.writeFileSync(path.join(unpacked, 'font.zst'), 'oops');
    assert.throws(() => readClientFiles(archive), /校驗失敗.*font\.zst/);
    fs.unlinkSync(path.join(unpacked, 'font.zst'));
    assert.throws(() => readClientFiles(archive), /ENOENT.*font\.zst/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
