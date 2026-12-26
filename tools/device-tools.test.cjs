// Optional integration with a copy of the exact helpers that T3 installs. No device or daemon is contacted.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const acorn = require('acorn');
const { pathToFileURL } = require('node:url');
const { patchTool, deviceImport } = require('./deviceTools.cjs');

const root = process.env.T3_ZH_DEVICE_TOOLS;
const integration = (name, run) => test(name, { skip: !root, timeout: 10000 }, run);
const android = { name: 't3-' + 'b'.repeat(24), device: { platform: 'android' }, appBundleId: 'org.example.test' };
const agent = file => path.join(root, 'agent-device/node_modules/agent-device/dist/src', file);

// Run pinned platform decisions with observation and lifecycle adapters, never a phone.
function decision(file, marker, scope) {
  const source = fs.readFileSync(agent(file), 'utf8');
  const js = process.env.T3_ZH_DEVICE_BASELINE ? source : patchTool(file, source);
  const matches = acorn.parse(js, { sourceType: 'module', ecmaVersion: 'latest' }).body
    .filter(node => node.type === 'FunctionDeclaration' && js.slice(node.start, node.end).includes(marker));
  assert.equal(matches.length, 1, marker);
  const { start, end } = matches[0];
  return vm.runInNewContext('(' + js.slice(start, end) + ')', scope, { timeout: 1000 });
}

test('只修補指定的工具模組，找不到唯一接點就停止', () => {
  const src = 'function args(t){return t.useSrc?["--experimental-strip-types",t.srcPath]:[t.distPath]}';
  assert.equal(patchTool('other.js', src), src);
  const js = patchTool('daemon-client-lifecycle.js', src);
  for (const input of ['', src + src, js]) assert.throws(() => patchTool('daemon-client-lifecycle.js', input));
  const command = vm.runInNewContext(js + ';args', { process: { execArgv: ['--import', 'hook', '--other'] } });
  assert.deepEqual([...command({ distPath: 'daemon.js' })], ['--import', 'hook', 'daemon.js']);
  assert.deepEqual([...command({ useSrc: true, srcPath: 'daemon.ts' })], ['--experimental-strip-types', 'daemon.ts']);
});

integration('移除 Android 連線保留工具啟動的 App，指定要關的 App 仍可關閉', () => {
  const target = decision('session2.js', 'appProvenance', { ur: () => false });
  const detach = { positionals: [], flags: {} };
  assert.equal(target(detach, android), undefined);
  assert.equal(target(detach, { ...android, appProvenance: 'attached' }), undefined);
  assert.deepEqual(target({ positionals: ['org.example.other'] }, android), ['org.example.other']);
  for (const session of [{ ...android, name: 'outside' }, { ...android, device: { platform: 'ios' } },
    { ...android, lease: { leaseProvider: 'pool' } }]) {
    assert.equal(target(detach, session)[0], android.appBundleId);
  }
});

integration('背景連線即使曾開機也不會自行關機，明確關機仍交回原廠處理', async () => {
  const closing = decision('session2.js', 'bootedByOpen', { Gn: async () => ({ status: 'renewed' }) });
  const args = { session: { ...android, bootedByOpen: true }, localFamily: true };
  assert.equal((await closing(args)).shutdownRequested, false);
  assert.equal((await closing({ ...args, explicitShutdown: true })).shutdownRequested, true);
  assert.equal((await closing({ ...args, session: { ...args.session, name: 'outside' } })).shutdownRequested, true);
});

integration('前景切到 Android 設定會指出目前位置，權限提示與離開到桌面的警告保留', async () => {
  let observed;
  const check = decision('interaction2.js', 'The tap likely escaped', {
    ze: () => false, Ve: async () => observed,
    i: class extends Error { constructor(code, message, details) { super(message); Object.assign(this, { code, details }); } }
  });
  const action = { command: 'press', targetLabel: 'Settings', focusedPackageBefore: android.appBundleId };
  observed = { expectedPackage: android.appBundleId, foregroundPackage: 'com.android.settings' };
  assert.match(await check(android, action, {}), /com\.android\.settings/);
  await assert.rejects(check({ ...android, name: 'outside' }, action, {}), { code: 'COMMAND_FAILED' });
  observed = { ...observed, permissionDialog: true, hint: 'inspect permission' };
  assert.match(await check(android, action, {}), /permission dialog.*inspect permission/);
  observed = { ...observed, permissionDialog: false, foregroundPackage: 'com.android.launcher3' };
  await assert.rejects(check(android, action, {}), { code: 'COMMAND_FAILED' });
  observed = null;
  assert.equal(await check(android, action, {}), undefined);
});

async function hub(t) {
  const file = path.join(root, 'expo-device-hub/node_modules/expo-device-hub/vendor/serve-emu/dist/middleware.js');
  if (!process.env.T3_ZH_DEVICE_BASELINE) await import(deviceImport());
  const { createApp, createRouter } = await import(pathToFileURL(file));
  const active = new Set(), timers = new Set(), online = new Set(['alpha', 'beta']);
  let now = 0;
  const clock = { now: () => now, setInterval: fn => (timers.add(fn), fn), clearInterval: fn => timers.delete(fn) };
  const tick = async seconds => {
    for (let n = 0; n < seconds; n++) { now += 1000; for (const fn of [...timers]) fn(); }
    await new Promise(resolve => setImmediate(resolve));
  };
  const recording = { active: false, snapshot: () => null };
  const router = createRouter({}, {
    listDevices: async () => [...online].map(serial => ({ serial })),
    stopEmulator: () => assert.fail('釋放串流不應關機'),
    createApp: opts => createApp({ ...opts, screenRecording: recording }, {
      clock, readOrientation: async () => null,
      startSession: async ({ serial }) => {
        active.add(serial);
        let end;
        const frames = new Promise(resolve => { end = resolve; });
        return {
          mode: 'scrcpy', meta: { width: 320, height: 640, codecId: 'h264', deviceName: serial },
          controls: { enqueueVideoReset: () => ({ completion: Promise.resolve() }) },
          onFatal: () => () => {}, readFrame: () => frames, close: async () => { active.delete(serial); end(null); }
        };
      }
    })
  });
  t.after(() => router.stopAll());
  const watch = async serial => {
    const { app } = await router.ensure(serial);
    let leave;
    router.attachWebSocket({ send() {}, close() {}, onMessage() {}, onClose(fn) { leave = fn; } },
      { serial, video: true, frameMeta: true });
    return { app, leave };
  };
  return { active, online, tick, watch, recording, router };
}

integration('最後一個觀看者離開才放掉該台的串流，重連、另一台與錄影互不干擾', async t => {
  const { active, online, tick, watch, recording } = await hub(t);
  const a = await watch('alpha'), a2 = await watch('alpha'), b = await watch('beta');
  a.leave();
  await tick(10);
  assert.deepEqual([...active], ['alpha', 'beta']);
  a2.leave();
  await tick(2);
  const back = await watch('alpha');
  assert.equal(back.app, a.app, '短暫斷線可沿用串流');
  back.leave();
  await tick(10);
  assert.deepEqual([...active], ['beta']);
  online.delete('alpha');
  await assert.rejects(watch('alpha'), /not connected/);
  online.add('alpha');
  const fresh = await watch('alpha');
  assert.notEqual(fresh.app, a.app);
  recording.active = true;
  b.leave();
  await tick(10);
  assert.ok(active.has('beta'));
  recording.active = false;
  fresh.leave();
  await tick(10);
  assert.equal(active.size, 0);
});

integration('單次探測建立的串流無人觀看時也會釋放', async t => {
  const { router, active, tick } = await hub(t);
  const response = await router.handleRequest(new Request('http://localhost/api?device=alpha'));
  assert.equal(response.status, 200);
  assert.ok(active.has('alpha'));
  await tick(10);
  assert.equal(active.size, 0);
});
