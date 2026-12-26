const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const acorn = require('acorn');
const { readArchive } = require('./asarRewrite');
const { patchCodexUsage } = require('./patchCodexUsage.cjs');
const patchedServer = process.env.T3_ZH_TEST_SERVER_ASAR ?? path.join(__dirname, '../builds/0.1.18/zh-release/server.asar');

const original = 'const codexRoutesSpendNativeQuota=(e,t)=>e.requiresOpenaiAuth&&e.account?.type!==`apiKey`&&routesToNativeOpenai(t),next=1;';
const local = 'http://127.0.0.1:41873/codex';
const login = { requiresOpenaiAuth: true, account: { type: 'chatgpt' } };
const canRead = vm.runInNewContext(patchCodexUsage(original) + 'codexRoutesSpendNativeQuota', {
  routesToNativeOpenai: url => url === 'https://chatgpt.com/backend-api/codex',
  codexRouteBaseUrl: url => url
});

test('ChatGPT 登入經本機防護程式轉送可查詢 Codex 用量', () => {
  assert.equal(canRead(login, local), true);
});

test('其他轉送網址和未解析的位址維持原判斷', () => {
  for (const url of [local + '-other', local + '?other', 'http://127.0.0.1:41874/codex',
    'http://192.0.2.1:41873/codex', 'https://example.com/codex', undefined]) {
    assert.equal(canRead(login, url), false, String(url));
  }
});

test('本機轉送只對需要 OpenAI 登入的 ChatGPT 帳號查詢', () => {
  for (const account of [null, { type: 'apiKey' }, { type: 'amazonBedrock' }, { type: 'gcp' }]) {
    assert.equal(canRead({ ...login, account }, local), false);
  }
  assert.equal(canRead({ ...login, requiresOpenaiAuth: false }, local), false);
});

test('官方連線沿用原本的登入與金鑰判斷', () => {
  const url = 'https://chatgpt.com/backend-api/codex';
  assert.equal(canRead(login, url), true);
  assert.equal(canRead({ ...login, account: { type: 'apiKey' } }, url), false);
  assert.equal(canRead({ ...login, requiresOpenaiAuth: false }, url), false);
});

test('用量判斷接點消失、重複或已修補時停止建置', () => {
  for (const [source, count] of [['', 0], [original + original, 2], [patchCodexUsage(original), 0]]) {
    assert.throws(() => patchCodexUsage(source), new RegExp('found ' + count + ': codexRoutesSpendNativeQuota'));
  }
});

test('Windows 成品初次讀取與重新整理共用用量判斷，仍顯示自訂端點', { skip: !fs.existsSync(patchedServer) }, () => {
  const archive = readArchive(patchedServer);
  const modules = archive.files.filter(([name, entry]) => name.endsWith('.mjs') && archive.read(entry).includes('codexRoutesSpendNativeQuota='));
  assert.equal(modules.length, 1);
  const source = archive.read(modules[0][1]).toString();
  assert.equal(source.match(/codexRoutesSpendNativeQuota\(/g)?.length, 2);
  assert.match(source, /!\w+\.skipNativeUsage&&\w+!==void 0&&codexRoutesSpendNativeQuota\(\w+,\w+\.config\)/);
  assert.match(source, /if\(!codexRoutesSpendNativeQuota\(\w+,\w+\.config\)\)return/);

  // Keep the actual route selection and quota code. Only the config decoder and its failure check are stubs.
  const { body } = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  const functions = body.filter(n => n.type === 'FunctionDeclaration' &&
    ['codexRouteBaseUrl', 'routesToNativeOpenai', 'codexCustomEndpoint'].includes(n.id.name));
  const guard = body.flatMap(n => n.declarations ?? []).find(n => n.id.name === 'codexRoutesSpendNativeQuota');
  const api = vm.runInNewContext(functions.map(n => source.slice(n.start, n.end)).join('\n') +
    '\nconst ' + source.slice(guard.start, guard.end) + '; ({codexRoutesSpendNativeQuota, codexCustomEndpoint})',
    { Wt: value => ({ value }), x: () => false, URL });
  const custom = { model_provider: 'relay', model_providers: { relay: { base_url: local } } };
  assert.equal(api.codexCustomEndpoint(custom), new URL(local).origin);
  assert.equal(api.codexRoutesSpendNativeQuota(login, custom), true);
  assert.equal(api.codexRoutesSpendNativeQuota(login, { openai_base_url: local }), true);
  assert.equal(api.codexRoutesSpendNativeQuota(login, { openai_base_url: local + '-other' }), false);
  assert.equal(api.codexRoutesSpendNativeQuota({ ...login, account: { type: 'apiKey' } }, custom), false);
  assert.equal(api.codexRoutesSpendNativeQuota(login, {}), true);
});
