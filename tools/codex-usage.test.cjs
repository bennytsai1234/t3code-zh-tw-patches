const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { patchCodexUsage } = require('./patchCodexUsage.cjs');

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
