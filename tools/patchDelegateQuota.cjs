// Backport the delegate launch deadline from pingdotgg/t3code@2cd613357e53 to 0.1.18.
// A failure must follow the normal start-failure path so it wakes the parent without
// launching the model. Regular turns and unknown reset times keep the native policy.
const { once } = require('./asarRewrite');

function zhModelReset(account, model, matches) {
  if (!model || !account.modelResets.size) return 0;
  let reset = account.modelResets.get(model)?.reset ?? 0;
  for (const { model: window, reset: end } of account.modelResets.values()) {
    if (typeof window === 'object' && (window.modelIds?.includes(model) ?? matches(window, model)))
      reset = Math.max(reset, end);
  }
  return reset;
}

function* zhReleaseLimited(account, now, signal) {
  if (!account.quota?.reset && !account.modelResets.size) return;
  for (const job of account.pending) {
    const reset = Math.max(account.quota?.reset ?? 0, modelBlocked(account, job.model));
    if (reset > now && reset > job.waitUntil) {
      account.pending.delete(job);
      yield* signal(job.ready, reset);
    }
  }
}

class ZhDelegateQuota extends Error {
  constructor(reset) {
    super('Delegate quota exceeded');
    this.resetAt = new Date(reset).toISOString();
  }
}

function patchDelegateQuota(src, platform) {
  const ids = {
    linux:   { matches: 'cv', now: 'Lp', signal: 'ho', wait: 'rs', fail: 'Cd', scoped: 'nl', recover: 'Nc', squash: 'jl', start: 'ie', failure: 'at' },
    windows: { matches: 'Lm', now: 'Jl', signal: 'Qn', wait: 'Nr', fail: 'Xs', scoped: 'ha', recover: 'Xi', squash: 'za', start: 'te', failure: 'B4' },
  }[platform];
  if (!ids) throw Error('Unsupported delegate runtime');
  const limit = 5 * 60_000;
  const blocked = 'function modelBlocked({modelResets:t},u){return u&&t.size&&(t.has(u)||t.values().some(({model:t})=>typeof t==`object`&&(t.modelIds?.includes(u)??' + ids.matches + '(t,u))))}';
  src = once(src, blocked, [zhModelReset, zhReleaseLimited, ZhDelegateQuota,
    'function modelBlocked(t,u){return zhModelReset(t,u,' + ids.matches + ')}',
    'function zhParks(reset,now){return reset>now&&reset<=now+' + limit + '}',
  ].join('\n') + '\n');

  // Decide on every dispatch, including new limits reported while a job is pending.
  // Only short holds need a reserved worker. Long ones must reach the failure path.
  src = once(src, 'let w=quotaDeadline(b.quota);if(w>t)',
    'yield*zhReleaseLimited(b,t,' + ids.signal + ');let w=quotaDeadline(b.quota);if(w>t)');
  src = once(src, 'if(quotaDeadline(x?.quota)>u)', 'if(zhParks(quotaDeadline(x?.quota),u))');
  src = once(src, '(quotaDeadline(_.quota)>u||modelBlocked(_,b))',
    'zhParks(Math.max(quotaDeadline(_.quota),modelBlocked(_,b)),u)');
  const acquire = 'function*(t,u,p,m,b,S){let C=yield*';
  src = once(src, '(`DelegateLaunches.acquire`)(' + acquire,
    '(`DelegateLaunches.acquire`)(function*(t,u,p,m,b,S){const waitUntil=(yield*' + ids.now + ')+' + limit + ';let C=yield*');
  src = once(src, 'parent:u,arrival:++x,parentTurn:x,instanceId:t', 'waitUntil,parent:u,arrival:++x,parentTurn:x,instanceId:t');
  const waiting = 'yield*' + ids.wait + '(E.ready),m.setResendWaiting&&(yield*m.setResendWaiting(!1))';
  src = once(src, waiting,
    'E.reset=yield*' + ids.wait + '(E.ready),m.setResendWaiting&&(yield*m.setResendWaiting(!1));' +
    'if(E.reset!==void 0)return yield*' + ids.fail + '(new ZhDelegateQuota(E.reset))');

  // Capture the same attempt the queue admitted. failStartingRun already ignores
  // cancelled/replaced runs. Handle only this error after the lease scope closes.
  src = once(src, '&&(p=yield*t.acquire(v.providerInstanceId,',
    '&&(captureStartingRun(v),p=yield*t.acquire(v.providerInstanceId,');
  const boundary = '}).pipe(' + ids.scoped + ',' + ids.recover + '(t=>!';
  const start = src.indexOf('(`ProviderTurnStartService.start`)');
  const end = src.indexOf('return ProviderTurnStartServiceV2.of({start:' + ids.start + ',failStartingRun:', start);
  if (start < 0 || end < 0) throw Error('Missing provider turn start service');
  const handler = ids.recover + '(c=>' + ids.squash + '(c) instanceof ZhDelegateQuota&&f?.activeAttemptId!=null&&f.rootNodeId!=null,' +
    'c=>zhFailStart({threadId:u.threadId,runId:u.runId,attemptId:f.activeAttemptId,rootNodeId:f.rootNodeId,resetAt:' + ids.squash + '(c).resetAt}))';
  const body = once(src.slice(start, end), boundary, '}).pipe(' + ids.scoped + ',' + handler + ',' + ids.recover + '(t=>!');
  src = src.slice(0, start) + body + 'let zhFailStart;' + src.slice(end);
  src = once(src, 'failStartingRun:' + (platform === 'linux' ? 'G' : 'q') + '(`ProviderTurnStartService.failStartingRun`)',
    'failStartingRun:zhFailStart=' + (platform === 'linux' ? 'G' : 'q') + '(`ProviderTurnStartService.failStartingRun`)');
  src = once(src, 'rootNodeId:p,message:m,unreleasedProviderThread:_', 'rootNodeId:p,message:m,resetAt:zhReset,unreleasedProviderThread:_');
  const failure = 'title:`Turn failed to start`,failure:' + ids.failure + '(';
  return once(src, failure + '{message:m??', failure +
    'zhReset?{class:"usage_limit",resetAt:zhReset,message:"Provider usage limit reached. Try again at "+zhReset+"."}:{message:m??');
}

module.exports = { patchDelegateQuota };
