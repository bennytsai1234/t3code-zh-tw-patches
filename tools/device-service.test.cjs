// Point T3_ZH_DEVICE_RUNTIME at a disposable Linux runtime (t3 + node_modules). Load its real
// service with in-memory hosts and mocked HTTP. Never start a server or read T3 settings.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { tmpdir } = require('node:os');
const { webcrypto } = require('node:crypto');
const { Script } = require('node:vm');
const { deviceImport } = require('./deviceTools.cjs');
const { setTimeout: wait } = require('node:timers/promises');
const runtime = process.env.T3_ZH_DEVICE_RUNTIME;
const integration = (name, run) => test(name, { skip: !runtime, timeout: 12000 }, run);

let r, head, run, digest, scope;
if (runtime) {
  let folder, closeScope;
  before(async () => {
    folder = fs.mkdtempSync(path.join(tmpdir(), 't3-device-service-'));
    const exe = fs.readFileSync(path.join(runtime, 't3'));
    const raw = exe.toString('latin1');
    // Each SEA asset has two little-endian lengths, for its key and contents.
    for (const match of raw.matchAll(/\.mjs/g)) {
      const key = raw.slice(match.index - 100, match.index + 4).match(/[\w-]+\.mjs$/)?.[0];
      if (!key) continue;
      const offset = match.index + 4 - key.length - 8;
      if (exe.readBigUInt64LE(offset) !== BigInt(key.length)) continue;
      const start = offset + 16 + key.length;
      const length = Number(exe.readBigUInt64LE(start - 8));
      assert.ok(start + length <= exe.length);
      fs.writeFileSync(path.join(folder, key), exe.subarray(start, start + length));
    }
    fs.symlinkSync(path.resolve(runtime, 'node_modules'), path.join(folder, 'node_modules'), 'dir');
    const load = (name) => import(pathToFileURL(path.join(folder, name)));
    const layer = 'runtimeLayer-DV-cKz0p.mjs';
    fs.appendFileSync(
      path.join(folder, layer),
      '\nexport{Uce as labService,ll as labDigest,E0 as labSettings,df as labScope,ea as provide,W as gen,Da as asResult,' +
        'Y as unit,Cd as fail,stateStream,releaseAgentDeviceSession,remoteDeviceScript,deviceHubNodeArgs};\n'
    );
    r = await load(layer);
    const schema = await load('Schema-CxVWvKGG.mjs');
    run = schema.Rl(schema.gg());
    scope = await run(schema.bf());
    closeScope = () => run(schema.gf(scope, schema.N_()));
    digest = schema.rs;
    head = (await load('Stream-gCcji8DV.mjs')).jt;
  });
  after(async () => {
    try {
      await closeScope?.();
    } finally {
      if (folder) fs.rmSync(folder, { recursive: true, force: true });
    }
  });
}

const target = (threadId = 'one', deviceId = 'alpha', hostId = 'local') => ({
  threadId,
  deviceId,
  hostId,
  platform: 'android',
});
async function make(options = {}) {
  const ok = (v) => r.asResult(r.unit, v),
    fail = r.fail;
  const results = [],
    units = ['alpha', 'beta'].map((id) => ({
      id,
      name: id,
      platform: 'android',
      physical: !options.emulator,
      booted: true,
      version: '13',
    }));
  const settings = {
    enableDeviceSupport: true,
    enableAgentDeviceAccess: true,
    deviceOnboardingCompleted: true,
  };
  const settingsService = {
    getSettings: r.gen(function* () {
      return settings;
    }),
  };
  const ready = {
    devices: {
      list: r.gen(function* () {
        return { devices: units };
      }),
      attach: (d) =>
        r.gen(function* () {
          results.push(['attach', d.id]);
        }),
      boot: (d) => ok(d.id),
      shutdown: (d) =>
        r.gen(function* () {
          results.push(['shutdown', d.id]);
          if (options.shutdownError) return yield* fail(options.shutdownError);
        }),
    },
    run: () => ok({ code: 1, stderr: 'ffmpeg missing', stdout: '' }),
    nodePath: process.execPath,
    releaseAgentSession: (name, id) =>
      r.gen(function* () {
        results.push(['release', name, id]);
        if (options.error) return yield* fail(options.error);
      }),
    agentDevice: { baseUrl: 'http://127.0.0.1:1', token: 'test', entryPath: '/isolate' },
  };
  const host = (id, kind) => ({
    id,
    label: id,
    platformAvailability: (p) => ok({ available: true, platform: p }),
    summary: ok({ id, kind, platforms: [{ platform: 'android', available: true }] }),
    ensureReady: () => ok(ready),
    ensureAgentReady: () => ok(ready),
    current: r.gen(function* () {
      return options.missing ? null : ready;
    }),
    stopAgent: r.unit,
    stop: r.unit,
  });
  const launchers = {
    bind: ({ session }) => ok(session),
    release: (session) =>
      r.gen(function* () {
        results.push(['fallback', session]);
      }),
    prune: () => r.unit,
  };
  const svc = await run(
    r
      .labService(
        new Map([
          ['local', host('local', 'local')],
          ['remote', host('remote', 'ssh')],
        ]),
        undefined,
        () => ok('/isolate'),
        undefined,
        launchers
      )
      .pipe(
        r.provide(r.labSettings, settingsService),
        r.provide(r.labScope, scope),
        r.provide(r.labDigest, { digest: (alg, data) => digest(webcrypto, alg, data) })
      )
  );
  const open = async (input, background = true) => {
    const session = await run(svc.open(input, { workspaceRoot: '/isolate', background }));
    await run(svc.agentLauncher({ ...input, targetArgs: [] }));
    return session;
  };
  const ui = async () => (await run(head(r.stateStream(svc)))).value;
  const state = async () => await run(svc.state);
  return {
    svc,
    results,
    units,
    settings,
    open,
    ui,
    state,
    run,
    ready,
    ok,
    close: (input) => run(svc.close(input)),
  };
}
integration('遠端啟動內容可解析，只在兩個工具套用補丁，保留 Windows 的模擬器視窗防護', () => {
  const script = r.remoteDeviceScript('isolated-test', 'agent-start');
  new Script(script);
  assert.ok(script.includes('const nodeArgs = ' + JSON.stringify(['--import', deviceImport()]) + ';'));
  assert.equal(script.split('...nodeArgs,').length - 1, 2);
  assert.match(script, /\.\.\.nodeArgs,\s*hubEntry,\s*"--port"/);
  assert.match(script, /\.\.\.nodeArgs,\s*agentEntry,\s*"devices",\s*"--json"/);
  const args = r.deviceHubNodeArgs('hub.js', 'win32');
  assert.equal(args[0], '--import');
  assert.match(decodeURIComponent(args[1]), /windowsHide:\s*true/);
  assert.equal(args.at(-1), 'hub.js');
});

integration('已開著的面板只會收到手動開啟或明確要求顯示的裝置', async () => {
  const c = await make();
  const updates = await run(c.svc.subscribe.pipe(r.provide(r.labScope, scope)));
  await c.open(target());
  await c.open(target('two', 'beta'), false);
  const snapshots = updates.subscription.pollUpTo(Infinity);
  assert.equal(snapshots.at(-1).revision, (await c.state()).revision);
  assert.ok(snapshots.every((state) => state.sessions.every((session) => session.threadId === 'two')));
  assert.equal(snapshots.at(-1).sessions[0].deviceId, 'beta');
  assert.equal((await c.state()).sessions.length, 2);
});

integration('背景保留本對話的控制權，不向畫面發佈投影', async () => {
  const c = await make();
  const t = target();
  await c.open(t);
  assert.equal((await c.state()).sessions.length, 1);
  assert.equal((await c.ui()).sessions.length, 0);
  const [claim] = await c.run(c.svc.agentClaims(target('second')));
  assert.equal(claim.threadId, t.threadId);
});
integration('只有互動模式需要模擬器的影片編碼器', async () => {
  const c = await make({ emulator: true });
  await c.open(target());
  await assert.rejects(c.open(target(), false), /ffmpeg/);
});
integration('重複背景操作保留手動投影，但舊的閒置回收不能關掉新連線', async () => {
  const c = await make();
  await c.open(target('one', 'alpha'), false);
  const [a] = (await c.ui()).sessions;
  assert.ok(a);
  await wait(5);
  await c.open(target('one', 'alpha'));
  const [b] = (await c.ui()).sessions;
  assert.equal(a.openedAt, b.openedAt);
  assert.notEqual(a, b);
  assert.equal(await c.run(c.svc.releaseIdleClaim(a, c.ok(true))), false);
});
integration('依主機、對話和裝置分開清理，同一連線只關一次', async () => {
  const c = await make();
  const t = target();
  await Promise.all([
    c.open(t),
    c.open(target('two')),
    c.open(target('one', 'beta')),
    c.open(target('one', 'alpha', 'remote')),
  ]);
  assert.equal((await c.state()).sessions.length, 4);
  await Promise.all([c.close(t), c.close(t)]);
  assert.deepEqual(
    c.results.filter(([k]) => k !== 'attach').map((r) => r[0]),
    ['release']
  );
  assert.equal((await c.state()).sessions.length, 3);
  await c.close(target('one', 'beta'));
  await c.close(target('one', 'alpha', 'remote'));
  await c.close(target('two'));
  const calls = c.results.filter(([k]) => k !== 'attach');
  assert.equal(calls.length, 4);
  assert.equal(new Set(calls.map(([, name]) => name)).size, 4);
});
integration('只回收已閒置且仍為同一筆的控制權', async () => {
  const c = await make();
  await c.open(target());
  const [a] = (await c.state()).sessions;
  assert.equal(await c.run(c.svc.releaseIdleClaim(a, c.ok(false))), false);
  assert.equal(await c.run(c.svc.releaseIdleClaim(a, c.ok(true))), true);
  assert.equal(await c.run(c.svc.releaseIdleClaim(a, c.ok(true))), false);
  assert.deepEqual(
    c.results.filter(([k]) => k !== 'attach').map((r) => r[0]),
    ['release']
  );
});
integration('遠端尚未重連或拒絕移除時保留紀錄', async () => {
  const options = {};
  const c = await make(options);
  const t = target('one', 'alpha', 'remote');
  await c.open(t);
  options.missing = true;
  await assert.rejects(c.close(t), /reconnecting/);
  assert.equal((await c.state()).sessions.length, 1);
  options.missing = false;
  options.error = Error('denied');
  await assert.rejects(c.close(t), /denied/);
  assert.equal((await c.state()).sessions.length, 1);
  options.error = null;
  await c.close(t);
  assert.equal((await c.state()).sessions.length, 0);
});
integration('裝置已離線時可重複移除本機紀錄，不會要求關機', async () => {
  const options = {};
  const c = await make(options);
  await c.open(target());
  c.units.length = 0;
  options.missing = true;
  await c.close(target());
  await c.close(target());
  assert.equal((await c.state()).sessions.length, 0);
  assert.equal(c.results.filter(([k]) => k === 'shutdown').length, 0);
});
integration('明確要求關機時只關指定裝置', async () => {
  const c = await make();
  await c.open(target());
  await c.open(target('two'));
  await c.open(target('one', 'beta'));
  await c.close({ ...target(), shutdown: true });
  assert.equal(c.results.filter(([kind]) => kind === 'release').length, 2);
  assert.deepEqual(
    c.results.filter(([k]) => k === 'shutdown'),
    [['shutdown', 'alpha']]
  );
  assert.deepEqual(
    (await c.state()).sessions.map((s) => s.deviceId),
    ['beta']
  );
});
integration('關機失敗仍保留控制權與重試途徑，重試只處理原裝置', async () => {
  const options = { shutdownError: Error('still running') };
  const c = await make(options);
  await c.open(target());
  const close = () => c.close({ ...target(), shutdown: true });
  await assert.rejects(close(), /still running/);
  assert.equal((await c.state()).sessions.length, 1);
  assert.equal((await c.run(c.svc.agentClaims(target('two')))).length, 1);
  options.shutdownError = null;
  await close();
  assert.equal((await c.state()).sessions.length, 0);
  assert.equal(c.results.filter(([kind]) => kind === 'release').length, 2);
});

integration('背景模式仍受裝置開關與代理權限限制', async () => {
  const c = await make();
  c.settings.enableAgentDeviceAccess = false;
  assert.equal(await c.run(c.svc.agentReadinessIfSupported('local')), null);
  c.settings.enableDeviceSupport = false;
  await assert.rejects(c.open(target()), { _tag: 'DeviceHostUnavailableError' });
  assert.equal((await c.state()).sessions.length, 0);
});

integration('服務失聯或閘道暫停時只補試一次，已移除仍視為成功', async () => {
  const c = await make();
  for (const first of [503, 'drop']) {
    let n = 0;
    const http = {
      pipe: () => ({
        execute: (req) => {
          const code = n++ ? 404 : first;
          return code === 'drop'
            ? r.fail({ _tag: 'HttpClientError', reason: { _tag: 'TransportError' } })
            : c.ok({
                status: code,
                request: req,
                json: c.ok({ error: { data: { code: 'SESSION_NOT_FOUND' } } }),
              });
        },
      }),
    };
    await c.run(r.releaseAgentDeviceSession(http, { baseUrl: 'http://test.invalid', token: 'test' })('sample'));
    assert.equal(n, 2);
  }
});
integration('拒絕存取、格式錯誤或關閉未確認不能當作成功', async () => {
  const c = await make();
  for (const [status, expected] of [
    [401, 1],
    [403, 1],
    [404, 1],
    [200, 1],
    [503, 2],
  ]) {
    let n = 0;
    const http = {
      pipe: () => ({
        execute: (req) => {
          n++;
          return c.ok({ status, request: req, json: c.ok({ error: { data: { code: 'COMMAND_FAILED' } } }) });
        },
      }),
    };
    await assert.rejects(
      c.run(r.releaseAgentDeviceSession(http, { baseUrl: 'http://test.invalid', token: 'test' })('sample')),
      {
        _tag: 'DeviceOperationError',
        message: [401, 403].includes(status) ? /denied.*access/i : /did not confirm the close/i,
      }
    );
    assert.equal(n, expected);
  }
});
