// Exercise the actual viewer and snapshot logic from an unpacked official client with a local clock,
// synthetic responses and no browser, network, hardware or real settings.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const acorn = require('acorn');
const patch = require('./patchDevice.cjs');
const localClient = path.join(__dirname, '../builds/0.1.18/linux-orig/client');
const client = process.env.T3_ZH_DEVICE_CLIENT || (existsSync(localClient) && localClient);
const baseline = process.env.T3_ZH_DEVICE_BASELINE;
const integration = (name, run) => test(name, { skip: !client, timeout: 10000 }, run);

function moduleText(file, edit) {
  const src = readFileSync(path.join(client, 'assets', file), 'utf8');
  return baseline ? src : edit(src);
}

function functionText(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name);
  return src.slice(start, acorn.parseExpressionAt(src, start, { ecmaVersion: 'latest' }).end);
}

test('工具預設在背景操作，只有明確要求顯示才交給面板，沿用原本的工作區', () => {
  const fixture = [
    'function* open(e,o){return [{deviceId:o.id,platform:o.platform},{workspaceRoot:yield*workspace()}]}',
    "// Boots it if needed and shows it in the user's Device panel.",
    '// The user is watching ${e.name} (${e.version}) in the Device panel.',
    "// what is open in this thread's Device panel",
    "// Remove a device from this thread's Device panel."
  ].join('\n');
  const js = patch.patchDeviceServer(fixture);
  const open = vm.runInNewContext(js + '\nopen', { workspace: function* () { return '/project'; } });
  for (const [input, background] of [[{}, true], [{ show: true }, false], [{ show: false }, true]]) {
    const [target, context] = open(input, { id: 'alpha', platform: 'android' }).next().value;
    assert.equal(context.workspaceRoot, '/project');
    assert.equal(context.background, background);
    assert.equal(target.deviceId, 'alpha');
  }
  for (const invalid of ['', fixture + fixture, js]) assert.throws(() => patch.patchDeviceServer(invalid));
});

test('收起裝置面板不會另開浮窗，瀏覽器原本的選項仍有效', () => {
  const fixture = [
    'function keys(t,r,i){return t.sessions.filter(e=>r(e)!==void 0).map(XZ)}',
    'function d6e(e,t,n){(n===null||eQ(n,e.threadId,t))&&VZ.getState().open(e,t)}',
    'function hide(e,t,n){n.autoShowFloatingPreview&&(t.kind===`browser`?f6e(e,t.tabId,n.previewState):d6e(e,t,n.deviceState))}'
  ].join('\n');
  const opened = [];
  const hide = vm.runInNewContext(patch.patchDevicePanel(fixture) + '\nhide', {
    f6e: (thread, tab) => opened.push([thread, tab])
  });
  hide('one', { kind: 'device' }, { autoShowFloatingPreview: true });
  hide('one', { kind: 'browser', tabId: 'a' }, { autoShowFloatingPreview: false });
  hide('two', { kind: 'browser', tabId: 'b' }, { autoShowFloatingPreview: true });
  assert.deepEqual(opened, [['two', 'b']]);
});

integration('裝置短暫離線後不會重新叫出關掉的預覽，明確再次顯示仍可開啟', () => {
  const src = moduleText('PierreEntryIcon-DWjsIoyw.js', patch.patchDevicePanel);
  const calls = [];
  const apply = vm.runInNewContext('(' + functionText(src, 'u6e') + ')', {
    ZZ: new Map(), $Z: new Map(), XZ: s => JSON.stringify(s), QZ: () => '', _i: (env, thread) => thread,
    VZ: { getState: () => ({ byThreadKey: {}, open: thread => calls.push(thread) }) }
  });
  const item = { hostId: 'host', id: 'alpha', platform: 'android' };
  const session = { threadId: 'one', hostId: 'host', deviceId: 'alpha', openedAt: 'first' };
  const publish = (devices, sessions) => apply('env', { devices, sessions }, { autoShowFloatingPreview: true });
  publish([item], []);
  publish([item], [session]);
  publish([], [session]);
  publish([item], [session]);
  assert.deepEqual(calls, ['one']);
  publish([item], [{ ...session, openedAt: 'second' }]);
  assert.deepEqual(calls, ['one', 'one']);
});

function viewer(responses = []) {
  const src = moduleText('DeviceStreamView-Tn3k2RN6.js', patch.patchDeviceStream);
  const document = new EventTarget();
  document.hidden = false;
  const timers = new Map(), sockets = [], status = [], probes = [], auth = [];
  let now = 0;
  class Socket {
    constructor() { sockets.push(this); }
    close(code = 1000) { this.closed = true; this.onclose?.({ code }); }
  }
  const env = {
    document, AbortController, WebSocket: Socket,
    setTimeout(fn, delay) { const id = {}; timers.set(id, { due: now + delay, fn }); return id; },
    clearTimeout: id => timers.delete(id),
    async fetch(url, { signal }) {
      probes.push(signal);
      const code = responses.shift() ?? 200;
      if (code === 'pending') return new Promise((resolve, reject) =>
        signal.addEventListener('abort', () => reject(Error('aborted')), { once: true }));
      return { status: code, ok: code === 200, json: async () => ({ error: 'device alpha is not connected' }) };
    },
    me: url => url, Gn: () => true, Tn: 2000, Le: () => ({ clear() {} }),
    wn: 5000, yn: 1000, bn: 15000, pn: () => null, te: () => true, F: x => x
  };
  const raw = functionText(src, 'ir');
  const entry = baseline ? '(' + raw + ')' :
    functionText(src, 'zhDeviceWatch') + '\n(...args)=>zhDeviceWatch(' + raw + ', ...args)';
  const create = vm.runInNewContext(entry, env, { timeout: 1000 });
  const stream = create({ deviceId: 'alpha', platform: 'android', access: { query: {} } }, { present() {} },
    { onStatus: (s, detail) => status.push([s, detail]), onInputConnected() {}, onUnauthorized: () => auth.push(now) }, x => x);
  const settle = () => new Promise(resolve => setImmediate(resolve));
  async function advance(ms) {
    const end = now + ms;
    await settle();
    for (;;) {
      const next = [...timers].sort((a, b) => a[1].due - b[1].due)[0];
      if (!next || next[1].due > end) break;
      const [id, { fn, due }] = next;
      timers.delete(id);
      now = due;
      fn();
      await settle();
    }
    now = end;
  }
  function visible(value) {
    document.hidden = !value;
    document.dispatchEvent(new Event('visibilitychange'));
  }
  return { probes, timers, sockets, status, stream, visible, advance, auth };
}

integration('長時間沒有畫面時重建連線，收起後沒有延遲重連', async () => {
  const v = viewer();
  v.stream.start();
  await v.advance(17000);
  assert.equal(v.sockets.length, 2);
  assert.ok(v.sockets[0].closed);
  v.stream.stop();
  await v.advance(60000);
  assert.equal(v.sockets.length, 2);
  assert.equal(v.timers.size, 0);
});

integration('明確離線時減少探測，不重開無效的串流，裝置恢復會自行接回', async () => {
  const v = viewer([503, 503, 503, 503, 200]);
  v.stream.start();
  await v.advance(11000);
  assert.equal(v.sockets.length, 0);
  assert.equal(v.probes.length, 4);
  assert.match(v.status.at(-1)[1], /離線/);
  await v.advance(4000);
  assert.equal(v.sockets.length, 1);
  v.stream.stop();
  assert.equal(v.timers.size, 0);
});

integration('隱藏分頁會中止探測和連線，切回才恢復，卸載後不復活', async () => {
  const v = viewer(['pending']);
  v.stream.start();
  await v.advance(10);
  v.visible(false);
  assert.equal(v.probes[0].aborted, true);
  await v.advance(30000);
  assert.equal(v.sockets.length, 0);
  v.visible(true);
  await v.advance(10);
  assert.equal(v.sockets.length, 1);
  v.visible(false);
  assert.ok(v.sockets[0].closed);
  v.stream.stop();
  v.visible(true);
  await v.advance(30000);
  assert.equal(v.probes.length, 2);
  assert.equal(v.timers.size, 0);
});

integration('拒絕存取仍走原廠重驗，不能用反覆開啟串流代替驗證', async () => {
  for (const code of [401, 403]) {
    const v = viewer([code]);
    v.stream.start();
    await v.advance(35000);
    assert.equal(v.auth.length, 1);
    assert.equal(v.sockets.length, 0);
    assert.equal(v.probes.length, 1);
    v.stream.stop();
  }
});
