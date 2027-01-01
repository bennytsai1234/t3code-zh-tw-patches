// Exercise the shipped queue, start-failure path and parent report without a live provider.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { pathToFileURL } = require('node:url');
const { readArchive } = require('./asarRewrite');
const { unpackRuntime } = require('./testRuntime.cjs');
const { patchDelegateQuota } = require('./patchDelegateQuota.cjs');

const runtime = process.env.T3_ZH_DEVICE_RUNTIME;
const windows = process.env.T3_ZH_TEST_SERVER_ASAR;
const integration = (name, fn) => test(name, { skip: !runtime, timeout: 6000 }, fn);

test('接點不存在就停止，不產生局部修補的版本', () => {
  for (const os of ['windows', 'linux']) assert.throws(() => patchDelegateQuota('', os), /one pinned-version match/);
});

test('Windows 成品包含排隊與啟動錯誤處理', { skip: !windows }, () => {
  const asar = readArchive(windows);
  const entry = asar.files.find(([name]) => name.endsWith('/runtimeLayer-JFlj00pm.mjs'))[1];
  const code = asar.read(entry).toString('utf8');
  assert.match(code, /yield\*zhReleaseLimited\(b,t,Qn\)/);
  assert.match(code, /new ZhDelegateQuota\(E.reset\)/);
  assert.match(code, /zhFailStart\(\{threadId:u.threadId/);
  assert.match(code, /class:"usage_limit",resetAt:zhReset/);
});

let r, run, temp, schema;
if (runtime) {
  before(async () => {
    temp = fs.mkdtempSync(path.join(tmpdir(), 't3-launch-'));
    unpackRuntime(runtime, temp);
    const layer = path.join(temp, 'runtimeLayer-DV-cKz0p.mjs');
    // Expose the exact start and failure closures. Supply only the queue, thread
    // records and event sink. Reaching the real provider or checkout would fail.
    const src = fs.readFileSync(layer, 'utf8');
    const begin = src.indexOf('ie=G(`ProviderTurnStartService.start`)');
    const end = src.indexOf('}));var RuntimeRequestResponseExecutionError=class', begin);
    assert.ok(begin >= 0 && end > begin);
    fs.appendFileSync(layer,
      '\nexport function startService(t,T,I){const ' + src.slice(begin, end) + '}\n' +
      'export {gE as queue,ProviderInstanceRegistry as registry,ea as provide,df as scopeTag,nl as scoped,' +
      'W as gen,Y as unit,J as succeed,tf as now,delegatedTaskProgress,subagentResultForRun,' +
      'delegatedCompletionWakeDetail,zhParks,modelBlocked as modelReset};\n');
    r = await import(pathToFileURL(layer));
    schema = await import(pathToFileURL(path.join(temp, 'Schema-CxVWvKGG.mjs')));
    run = schema.Rl(schema.gg());
  });
  after(() => { if (temp) fs.rmSync(temp, { recursive: true, force: true }); });
}

async function fixture(t) {
  const scope = await run(schema.bf());
  t.after(() => run(schema.gf(scope, schema.N_())));
  const registry = {
    getInstance: () => r.succeed(undefined),
    listInstances: r.succeed([{ instanceId: 'full', driverKind: 'codex' }]),
  };
  const q = await run(r.queue.pipe(r.provide(r.registry, registry), r.provide(r.scopeTag, scope)));
  async function limited(resetAt) {
    const updatedAt = await run(r.now);
    return run(q.observe('full', { id: 'previous', status: 'failed', updatedAt,
      failure: { class: 'usage_limit', message: 'Limit reached', resetAt } }));
  }
  const slot = { capacity: 4, release: r.unit };
  const acquire = (instance, id, s = slot) => q.acquire(instance, 'parent', id, s, 'model');
  return { q, limited, acquire, slot };
}

integration('尚未啟動的審查遇到長期限額，原派工者取得原因和恢復時間，其他帳號仍能開始', async t => {
  const { q, limited, acquire, slot } = await fixture(t);
  const resetAt = new Date(Date.now() + 86400000).toISOString();
  await limited(resetAt);
  assert.deepEqual(await run(q.quotaBlocks), []);
  assert.equal(await run(r.scoped(r.gen(function* () {
    return yield* (yield* acquire('other', 'two')).valid;
  }))), true);

  const child = { id: 'run', status: 'starting', ordinal: 1, userMessageId: 'input', startedAt: null,
    providerInstanceId: 'full', activeAttemptId: 'attempt', rootNodeId: 'root', modelSelection: { model: 'model' } };
  const context = {
    thread: { id: 'thread', lineage: { relationshipToParent: 'subagent', parentThreadId: 'parent' }, worktreePath: null },
    runs: [child], messages: [{ id: 'input', createdBy: 'agent' }], nodes: [{ id: 'root' }],
    attempts: [{ id: 'attempt' }], turnItems: [], subagents: [], providerTurns: [], providerThreads: [],
  };
  const events = [];
  const service = r.startService(q, {
    getThreadRecords: () => r.succeed(context),
    getTurnStartContext: () => r.succeed(context),
  }, event => r.gen(function* () { events.push(event); }));
  await run(service.start({ threadId: 'thread', runId: 'run', launchSlot: slot }));
  assert.equal(events.length, 1);
  const event = events[0];
  assert.equal(event.status, 'failed');
  assert.equal(event.item.failure.class, 'usage_limit');
  assert.equal(event.item.failure.resetAt, resetAt);
  const ended = { ...child, status: event.status, completedAt: event.now };
  const records = { ...context, runs: [ended], turnItems: [{ ...event.item, id: 'error', runId: child.id, ordinal: 1 }] };
  assert.equal(r.delegatedTaskProgress(records).state, 'result_available');
  const result = r.subagentResultForRun(records, ended);
  const detail = r.delegatedCompletionWakeDetail(['task'], [{ id: 'task', status: ended.status, result: result.text }]);
  assert.match(detail, /usage limit reached/);
  assert.ok(detail.includes(resetAt));

  // If a cancellation wins between queue admission and writing the failure,
  // the native start guard must keep it terminal and not deliver another result.
  const cancelled = r.startService(q, {
    getThreadRecords: () => r.succeed(context),
    getTurnStartContext: () => r.succeed({ ...context, runs: [{ ...child, status: 'cancelled' }] }),
  }, event => r.gen(function* () { events.push(event); }));
  await run(cancelled.start({ threadId: 'thread', runId: 'run', launchSlot: slot }));
  assert.equal(events.length, 1);
});

integration('已在等短期限額的任務，收到長期限額後立即交回', async t => {
  const { q, limited, acquire } = await fixture(t);
  await limited(new Date(Date.now() + 120000).toISOString());
  assert.deepEqual(await run(q.quotaBlocks), [['full', null]]);
  const { promise, resolve } = Promise.withResolvers();
  const pending = run(r.scoped(acquire('full', 'pending', { capacity: 4, release: r.gen(function* () { resolve(); }) })));
  await promise;
  const resetAt = new Date(Date.now() + 86400000).toISOString();
  const done = assert.rejects(pending, e => e.resetAt === resetAt);
  await limited(resetAt);
  await done;
});

integration('五分鐘內才保留等待，模型共用的額度取最晚的適用恢復時間', () => {
  const now = 100;
  assert.equal(r.zhParks(0, now), false);
  assert.equal(r.zhParks(now, now), false);
  assert.equal(r.zhParks(now + 300000, now), true);
  assert.equal(r.zhParks(now + 300001, now), false);
  const testAccount = { modelResets: new Map([
    ['a', { reset: 200, model: 'a' }], ['shared', { reset: 400, model: { modelIds: ['a', 'b'] } }],
  ]) };
  assert.equal(r.modelReset(testAccount, 'a'), 400);
  assert.equal(r.modelReset(testAccount, 'c'), 0);
});

integration('已取得執行位置的工作遇到長期限額，重新排隊也能交回', async t => {
  const { q, acquire } = await fixture(t);
  const resetAt = new Date(Date.now() + 3600000).toISOString();
  const retry = run(r.scoped(r.gen(function* () {
    const lease = yield* acquire('full', 'requeued');
    yield* q.observe('full', { id: 'other', status: 'failed', updatedAt: yield* r.now,
      failure: { class: 'usage_limit', message: 'Limit reached', resetAt } });
    assert.equal(yield* lease.valid, false);
    yield* lease.retry;
  })));
  await assert.rejects(retry, e => e.resetAt === resetAt);
});
