// Official 0.1.18 modules. Keep the device command, permission checks, host routing and authentication intact.
const { once } = require('./asarRewrite');
const { deviceImport } = require('./deviceTools.cjs');

function patchDeviceSchema(src) {
  const host = 'description:"Host from `device_list`. Default local."}))';
  const bool = src.match(/shutdown:(\w+)\((\w+)\.annotate\(\{description:`Also turn it off\. Default false\.`/);
  if (!bool) throw Error('找不到裝置開關的選用布林型別。');
  src = once(src, host + '})', host + ',show:' + bool[1] + '(' + bool[2] +
    '.annotate({description:"Show for viewing or takeover."}))})');
  // Rejecting credentials and losing a connection require different actions. Never echo a raw response.
  return once(src, 'request_failed:`Could not communicate with device support. Try refreshing devices.`',
    'request_failed:this.operation===`close`?[401,403].includes(this.cause?.response?.status)?' +
    '`Denied. Check device access.`:' +
    '`Device support did not confirm the close. Retry.`:' +
    '`Could not communicate with device support. Try refreshing devices.`');
}

function patchDeviceServer(src) {
  // This is the agent's open, not the picker. An old client connected to this server also stays quiet.
  src = once(src, 'deviceId:o.id,platform:o.platform},{workspaceRoot:yield*',
    'deviceId:o.id,platform:o.platform},{background:e.show!==!0,workspaceRoot:yield*');
  src = once(src, "Boots it if needed and shows it in the user's Device panel.",
    'Boots it if needed. Default background. Set `show` only when the user asks to watch or needs to take over.');
  src = once(src, 'The user is watching ${e.name} (${e.version}) in the Device panel.',
    'Connected to ${e.name} (${e.version}).');
  src = once(src, "what is open in this thread's Device panel", 'which devices are open in this thread');
  return once(src, "Remove a device from this thread's Device panel.", "Release this thread's device session.");
}

// Separate the snapshots used by panels from the host service's complete list of command targets.
function zhDeviceView(state) {
  return { ...state, sessions: state.sessions.filter(session => !session.background) };
}

// The same release is idempotent. Retry only a broken transport or temporarily unavailable gateway.
// The existing timeout surrounds both attempts. A rejected request or an unknown 404 must still fail.
function zhRetryClose(request, recover, sleep, flatMap, fail) {
  return request.pipe(recover(error =>
    error?._tag === 'HttpClientError' &&
      (error.reason?._tag === 'TransportError' || [502, 503, 504].includes(error.response?.status))
      ? sleep(300).pipe(flatMap(() => request))
      : fail(error)
  ));
}

// The SSH bootstrap is a separate bundled script in 0.1.18. Keep it within the original SEA
// allocation by using the indentation of this argument list. No other remote command changes.
function patchDeviceSsh(src) {
  src = once(src, '          [\n            hubEntry,\n            "--port",',
    '          [...nodeArgs, hubEntry, "--port",');
  return once(src, 'run(process.execPath, [agentEntry, "devices", "--json"], { env })',
    'run(process.execPath, [...nodeArgs,agentEntry,"devices","--json"], { env })');
}

function patchDeviceRuntime(src, platform) {
  const linux = platform === 'linux';
  if (!linux && platform !== 'windows') throw Error('未知的裝置平台。');
  // Local and SSH start their own pinned helpers. Only preload inside those processes.
  // The hub's separate Windows console workaround stays in deviceHubNodeArgs.
  src = once(src, '[...deviceHubNodeArgs(p.entryPath,S),', '[...zhDeviceArgs,...deviceHubNodeArgs(p.entryPath,S),');
  src = once(src, 'args:[t.entryPath,`devices`,`--json`]', 'args:[...zhDeviceArgs,t.entryPath,`devices`,`--json`]');
  src = once(src, 'const owner = ${JSON.stringify(t)};\nconst mode = ${JSON.stringify(u)};',
    'const owner = ${JSON.stringify(t)};\nconst mode = ${JSON.stringify(u)};\nconst nodeArgs = ${JSON.stringify(zhDeviceArgs)};');

  // Do not request a video encoder or prime a capture during an Android background boot.
  // The original availability checks, boot wait, iOS attachment and host lease still run.
  src = once(src, 'if(x.platform===`android`&&!x.physical&&!m.upstream)',
    'if(!f?.background&&x.platform===`android`&&!x.physical&&!m.upstream)');
  src = once(src, '`DeviceHubOperations.boot`)(function*(t){', '`DeviceHubOperations.boot`)(function*(t,ctx){');
  src = once(src, 'if(yield*w(t,m,u)){', 'if((yield*w(t,m,u))&&!ctx?.background){');
  src = once(src, 'platform:x.platform,openedAt:w};return yield*S.withPermit(',
    'platform:x.platform,openedAt:w,...f?.background?{background:!0}:{}};return yield*S.withPermit(');
  // Keep a fresh claim object (idle retirement checks identity), but preserve a user's existing view key.
  src = once(src, 'f=T.openedAs??u?.openedAs;return{...t,sessions:[',
    'f=T.openedAs??u?.openedAs;if(T.background&&u&&!u.background){delete T.background;T.openedAt=u.openedAt}return{...t,sessions:[');
  const publish = linux ? 'uh' : 'Hu';
  src = once(src, 'p=u.sessions.some(t=>!f.sessions.includes(t));return ' + publish + '(T,f)',
    'p=u.sessions.some(t=>!f.sessions.includes(t));return ' + publish + '(T,zhDeviceView(f))');
  const snapshot = linux ? 'fh(wm(f),pm(u))' : 'Dd(Wu(f),Pu(u))';
  src = once(src, 'let u=yield*t.subscribe,f=yield*t.state;return ' + snapshot,
    'let u=yield*t.subscribe,f=yield*t.state;return ' + snapshot.replace('(f)', '(zhDeviceView(f))'));

  src = patchDeviceClose(src, linux);
  const scoped = linux ? '$(v2(BG)),nl,qf(ql(15))' : '$(v_(JU)),ha,rl(Za(15))';
  const api = linux ? 'Ml,yl,$,Cd' : 'Ba,ja,$,Xs';
  src = once(src, scoped, scoped.replace(/,([\w$]+\(\w+\(15\)\))$/, ',r=>zhRetryClose(r,' + api + '),$1'));
  return src + '\nconst zhDeviceArgs=["--import",' + JSON.stringify(deviceImport()) + '];\n' +
    zhDeviceView + '\n' + zhRetryClose + '\n';
}

// A release confirmed by the daemon must not be sent a second time by launcher cleanup.
// Carry confirmations only within the same lifecycle operation. Keep the launcher's original
// lock and remove it only after a successful power-off, so a failed shutdown remains retryable.
function patchDeviceClose(src, linux) {
  src = once(src, 'P=k.withPermit(' + (linux ? 'W' : 'G') + '(function*(){if(!_)return;let{state:t}=',
    'P=confirmed=>k.withPermit(' + (linux ? 'W' : 'G') + '(function*(){if(!_)return;let{state:t}=');
  src = once(src, 'let p=f.filter(([t])=>!M.delete(t));yield*',
    'let p=f.filter(([t])=>!M.delete(t)&&!confirmed?.has(t));yield*');
  src = once(src, 'return yield*P,{...DeviceService.of({testHost:', 'return yield*P(),{...DeviceService.of({testHost:');
  const publish = linux ? 'f(t=>Q2(O,({state:u})=>{let f={...t(u),revision:u.revision+1}' :
    'u(t=>kv(O,({state:u})=>{let f={...t(u),revision:u.revision+1}';
  src = once(src, publish, publish.replace('(t=>', '((t,confirmed)=>'));
  src = once(src, '(({retired:t})=>t?P:Y)', '(({retired:t})=>t?P(confirmed):Y)');

  // Explicit close and idle retirement both release through the resolved host, including SSH.
  src = once(src, 'for(let{session:t,ready:u}of _)if(u?.releaseAgentSession)',
    'let confirmed=new Set;for(let{session:t,ready:u}of _)if(u?.releaseAgentSession)');
  src = once(src, 'yield*u.releaseAgentSession(f,t.deviceId)}if(t.shutdown)',
    'yield*u.releaseAgentSession(f,t.deviceId);confirmed.add(f)}if(t.shutdown)');
  src = once(src, 'sessions:t.sessions.filter(t=>!m.includes(t))}));return p}));t.shutdown',
    'sessions:t.sessions.filter(t=>!m.includes(t))}),confirmed);return p}));t.shutdown');
  src = once(src, 'return!1;if(m?.releaseAgentSession){let u=yield*agentDeviceSession(',
    'return!1;let confirmed;if(m?.releaseAgentSession){let u=yield*agentDeviceSession(');
  src = once(src, 'yield*m.releaseAgentSession(u,t.deviceId)}return yield*',
    'yield*m.releaseAgentSession(u,t.deviceId);confirmed=new Set([u])}return yield*');
  src = once(src, 'sessions:u.sessions.filter(u=>u!==t)})),!0}))}),locate=',
    'sessions:u.sessions.filter(u=>u!==t)}),confirmed),!0}))}),locate=');

  src = once(src, '(u,t.deviceId,t.platform,f)}else yield*', '(u,t.deviceId,t.platform,f,confirmed)}else yield*');
  src = once(src, '`DeviceService.shutdownDevice`)(function*(t,u,f,p){', '`DeviceService.shutdownDevice`)(function*(t,u,f,p,confirmed){');
  const shutdown = linux ? 'ee' : 'I';
  src = once(src, 'yield*(p?' + shutdown + '(p,m):m).pipe(', 'yield*(p?' + shutdown + '(p,m,confirmed):m).pipe(');
  src = once(src, '`DeviceService.shutdownWithLaunchers`)(function*(t,u){',
    '`DeviceService.shutdownWithLaunchers`)(function*(t,u,confirmed){');
  return once(src, 'p&&!M.has(t)&&(yield*N(t,p),f.push(t))',
    'p&&!M.has(t)&&(confirmed?.has(t)||(yield*N(t,p)),f.push(t))');
}

function patchDevicePanel(src) {
  // A missing device row is not a new handoff. Retain the baseline until the session actually ends.
  src = once(src, 't.sessions.filter(e=>r(e)!==void 0).map(XZ)',
    't.sessions.filter(e=>r(e)!==void 0||i?.has(XZ(e))).map(XZ)');
  // Explicit float controls still work. Collapsing a device panel must not open another viewer.
  src = once(src, 'function d6e(e,t,n){(n===null||eQ(n,e.threadId,t))&&VZ.getState().open(e,t)}', '');
  return once(src, 'n.autoShowFloatingPreview&&(t.kind===`browser`?f6e(e,t.tabId,n.previewState):d6e(e,t,n.deviceState))',
    'n.autoShowFloatingPreview&&t.kind===`browser`&&f6e(e,t.tabId,n.previewState)');
}

// Each mounted view owns a client. Its existing stop() tears down the decoder, sockets and WebRTC.
// An interruption can retry, a permanent error and a denied or expired ticket use the original UI.
function zhDeviceWatch(create, target, sink, events, resolve) {
  if (target.platform !== 'android' || target.serveSimOnly) return create(target, sink, events, resolve);
  let active = false, blocked = false, attempts = 0, timer;
  const resume = () => {
    if (active && !blocked && !document.hidden) client.start();
  };
  const pause = () => {
    clearTimeout(timer);
    client.stop();
    events.onInputConnected(false);
  };
  const visibility = () => document.hidden ? pause() : resume();
  const client = create(target, sink, {
    ...events,
    onStatus(status, detail) {
      if (status === 'streaming') attempts = 0;
      if (status === 'error') blocked = true;
      if (status !== 'connecting' || !attempts) events.onStatus(status, detail);
    },
    onUnauthorized() {
      blocked = true;
      events.onStatus('error', '裝置連線需要重新驗證，請確認登入狀態。');
      events.onUnauthorized();
    },
    onInterrupted(detail) {
      if (!active || blocked || document.hidden) return;
      pause();
      timer = setTimeout(resume, Math.min(5000, 1000 * 2 ** Math.min(attempts++, 3)));
      events.onStatus('error', detail);
    }
  }, resolve);
  return {
    ...client,
    start() {
      active = true;
      blocked = false;
      attempts = 0;
      document.addEventListener('visibilitychange', visibility);
      resume();
    },
    stop() {
      active = false;
      document.removeEventListener('visibilitychange', visibility);
      clearTimeout(timer);
      client.stop();
    }
  };
}

function patchDeviceStream(src) {
  src = once(src, 'l=ir({platform:e.platform,deviceId:e.deviceId,access:e.access',
    'l=zhDeviceWatch(ir,{platform:e.platform,deviceId:e.deviceId,access:e.access');
  src = once(src, 'setTimeout(()=>M?Ce():Y(r(F(`No video received from the device. Reconnect to try again.`)))',
    'setTimeout(()=>M?Ce():n.onInterrupted?n.onInterrupted("裝置沒有傳回畫面，正在重新連線…"):' +
    'Y(r(F(`No video received from the device. Reconnect to try again.`)))');
  // The original /api probe falls back to a video socket if an old host does not advertise WebRTC.
  // A confirmed transport failure or an authentication error must not fall through to that socket.
  src = once(src, 've=async()=>{let e=new AbortController,t=setTimeout(()=>e.abort(),wn);try{',
    'zhProbe,ve=async()=>{let e=new AbortController,t=setTimeout(()=>e.abort(),wn);if(n.onInterrupted)zhProbe=e;try{');
  src = once(src, 'if(!t.ok)return null;let n=pn(await t.json());if(te(n))return null;let r=mn(n.value.streamSettings??n.value.stream);',
    `if(!t.ok){
       if(zhProbe===e){
         if(t.status===401||t.status===403)$();
         else if(t.status>=500){
           const body=await t.json().catch(()=>null);
           if(zhProbe===e)n.onInterrupted(body?.error==="device "+o+" is not connected" ?
             "裝置目前離線，正在重新連線…" : "暫時連不上裝置服務，正在重試…");
         }
       }
       return null;
     }
     let info=pn(await t.json());if(te(info))return null;let r=mn(info.value.streamSettings??info.value.stream);`);
  src = once(src, 'return ae(r)?r.value:null}catch{return null}finally{clearTimeout(t)}},ye=async()=>{let e=await ve();',
    'return ae(r)?r.value:null}catch(error){if(zhProbe===e&&error instanceof TypeError)n.onInterrupted("連線中斷，正在重試…");' +
    'return null}finally{clearTimeout(t);if(zhProbe===e)zhProbe=null}},ye=async()=>{let e=await ve();');
  src = once(src, 'je=()=>{if(g)return;g=!0,N++,z++,K.clear(),',
    'je=()=>{if(g)return;g=!0,N++,z++,zhProbe?.abort(),zhProbe=null,K.clear(),');
  return src + '\n' + zhDeviceWatch + '\n';
}

module.exports = { patchDeviceSchema, patchDeviceServer, patchDeviceSsh, patchDeviceRuntime, patchDevicePanel, patchDeviceStream };
