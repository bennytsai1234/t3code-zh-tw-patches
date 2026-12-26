// Official 0.1.17 modules. Keep the device command, permission checks, host routing and authentication intact.
const { once } = require('./asarRewrite');
const { deviceImport } = require('./deviceTools.cjs');

function patchDeviceSchema(src) {
  const host = 'description:"Host from `device_list`. Default local."}))';
  const bool = src.match(/shutdown:(\w+)\((\w+)\.annotate\(\{description:`Also turn it off\. Default false\.`/);
  if (!bool) throw Error('找不到裝置開關的選用布林型別。');
  src = once(src, host + '})', host + ',show:' + bool[1] + '(' + bool[2] +
    '.annotate({description:"Show the device only if the user asks to watch or needs to take over. Default false."}))})');
  // Do not tell the caller to repeat an operation unless the daemon really did not confirm it.
  return once(src, 'request_failed:`Could not communicate with device support. Try refreshing devices.`',
    'request_failed:this.operation===`close`?`Device support did not confirm the close. Reconnect and retry closing this device.`:' +
    '`Could not communicate with device support. Try refreshing devices.`');
}

function patchDeviceServer(src) {
  // This is the agent's open, not the picker. An old client connected to this server also stays quiet.
  src = once(src, 'deviceId:a.id,platform:a.platform},{workspaceRoot:yield*',
    'deviceId:a.id,platform:a.platform},{background:e.show!==!0,workspaceRoot:yield*');
  src = once(src, "Boots it if needed and shows it in the user's Device panel.",
    'Boots it if needed. Runs in the background unless `show` is true.');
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

function patchDeviceRuntime(src, platform) {
  const linux = platform === 'linux';
  if (!linux && platform !== 'windows') throw Error('未知的裝置平台。');
  // Local and SSH start their own pinned helpers. Only preload inside those processes.
  // The hub's separate Windows console workaround stays in deviceHubNodeArgs.
  src = once(src, '[...deviceHubNodeArgs(p.entryPath,S),', '[...zhDeviceArgs,...deviceHubNodeArgs(p.entryPath,S),');
  src = once(src, 'args:[t.entryPath,`devices`,`--json`]', 'args:[...zhDeviceArgs,t.entryPath,`devices`,`--json`]');
  src = once(src, 'const owner = ${JSON.stringify(t)};\nconst mode = ${JSON.stringify(u)};',
    'const owner = ${JSON.stringify(t)};\nconst mode = ${JSON.stringify(u)};\nconst deviceArgs = ${JSON.stringify(zhDeviceArgs)};');
  src = once(src, "spawn(process.execPath, [hubEntry, '--port'", "spawn(process.execPath, [...deviceArgs, hubEntry, '--port'");
  src = once(src, "run(process.execPath, [agentEntry, 'devices', '--json']", "run(process.execPath, [...deviceArgs, agentEntry, 'devices', '--json']");

  // Do not request a video encoder or prime a capture during an Android background boot.
  // The original availability checks, boot wait, iOS attachment and host lease still run.
  src = once(src, 'if(v.platform===`android`&&!v.physical&&!m.upstream)',
    'if(!f?.background&&v.platform===`android`&&!v.physical&&!m.upstream)');
  src = once(src, '`DeviceHubOperations.boot`)(function*(t){', '`DeviceHubOperations.boot`)(function*(t,ctx){');
  src = once(src, 'if(yield*w(t,p,u)){', 'if((yield*w(t,p,u))&&!ctx?.background){');
  src = once(src, 'platform:v.platform,openedAt:b};return yield*x.withPermit(',
    'platform:v.platform,openedAt:b,...f?.background?{background:!0}:{}};return yield*x.withPermit(');
  // Keep a fresh claim object (idle retirement checks identity), but preserve a user's existing view key.
  src = once(src, 'f=C.openedAs??u?.openedAs;return{...t,sessions:[',
    'f=C.openedAs??u?.openedAs;if(C.background&&u&&!u.background){delete C.background;C.openedAt=u.openedAt}return{...t,sessions:[');
  const publish = linux ? 'x1' : 'Op';
  src = once(src, 'p=u.sessions.some(t=>!f.sessions.includes(t));return ' + publish + '(w,f)',
    'p=u.sessions.some(t=>!f.sessions.includes(t));return ' + publish + '(w,zhDeviceView(f))');
  const snapshot = linux ? 'M1(s1(f),T_(u))' : 'mm(Yp(f),gp(u))';
  src = once(src, 'let u=yield*t.subscribe,f=yield*t.state;return ' + snapshot,
    'let u=yield*t.subscribe,f=yield*t.state;return ' + snapshot.replace('(f)', '(zhDeviceView(f))'));

  // A confirmed daemon close has already ended the claim. Pruning still removes the launcher file.
  // Serialize binding with retirement, in the same lifecycle -> launcher lock order as shutdown.
  const bind = linux ? 'return yield*O.withPermit(U(function*(){let{state:p}=yield*h4(D);if(!p.sessions' :
    'return yield*O.withPermit(V(function*(){let{state:p}=yield*q0(D);if(!p.sessions';
  src = once(src, bind, bind.replace('yield*O.withPermit(', 'yield*x.withPermit(O.withPermit('));
  const end = linux ? 'return k.set(f,m),tu(m)}))}),state:' : 'return k.set(f,m),Po(m)}))}),state:';
  src = once(src, end, end.replace('}))})', '})))})'));
  for (const ready of ['f', 'm']) {
    const release = 'yield*' + ready + '.releaseAgentSession(u,t.deviceId)';
    src = once(src, release, release + ';k.delete(u);j.delete(u)');
  }
  const scoped = linux ? 'H(W2(gH)),Zl,Fm(qd(15))' : 'J(i0(FP)),Bu,Go(ba(15))';
  const api = linux ? 'Th,Bf,H,Rm' : 'jo,zo,J,la';
  src = once(src, scoped, scoped.replace(/,([\w$]+\(\w+\(15\)\))$/, ',r=>zhRetryClose(r,' + api + '),$1'));
  return src + '\nconst zhDeviceArgs=["--import",' + JSON.stringify(deviceImport()) + '];\n' +
    zhDeviceView + '\n' + zhRetryClose + '\n';
}

function patchDevicePanel(src) {
  // A missing device row is not a new handoff. Retain the baseline until the session actually ends.
  src = once(src, 't.sessions.filter(e=>r(e)!==void 0).map(YC)',
    't.sessions.filter(e=>r(e)!==void 0||i?.has(YC(e))).map(YC)');
  // Explicit float controls still work. Collapsing a device panel must not open another viewer.
  src = once(src, 'function Yae(e,t,n){(n===null||$C(n,e.threadId,t))&&KC.getState().open(e,t)}', '');
  return once(src, 'n.autoShowFloatingPreview&&(t.kind===`browser`?Xae(e,t.tabId,n.previewState):Yae(e,t,n.deviceState))',
    'n.autoShowFloatingPreview&&t.kind===`browser`&&Xae(e,t.tabId,n.previewState)');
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
  src = once(src, 'l=Fn({platform:e.platform,deviceId:e.deviceId,access:e.access',
    'l=zhDeviceWatch(Fn,{platform:e.platform,deviceId:e.deviceId,access:e.access');
  src = once(src, 'setTimeout(()=>P?we():J(i(f(`No video received from the device. Reconnect to try again.`)))',
    'setTimeout(()=>P?we():r.onInterrupted?r.onInterrupted("裝置沒有傳回畫面，正在重新連線…"):' +
    'J(i(f(`No video received from the device. Reconnect to try again.`)))');
  // The original /api probe falls back to a video socket if an old host does not advertise WebRTC.
  // A confirmed transport failure or an authentication error must not fall through to that socket.
  src = once(src, 'ye=async()=>{let e=new AbortController,t=setTimeout(()=>e.abort(),en);try{',
    'zhProbe,ye=async()=>{let e=new AbortController,t=setTimeout(()=>e.abort(),en);if(r.onInterrupted)zhProbe=e;try{');
  src = once(src, 'if(!t.ok)return null;let r=Ut(await t.json());if(n(r))return null;let i=Wt(r.value.streamSettings??r.value.stream);',
    `if(!t.ok){
       if(zhProbe===e){
         if(t.status===401||t.status===403)Q();
         else if(t.status>=500){
           const body=await t.json().catch(()=>null);
           if(zhProbe===e)r.onInterrupted(body?.error==="device "+s+" is not connected" ?
             "裝置目前離線，正在重新連線…" : "暫時連不上裝置服務，正在重試…");
         }
       }
       return null;
     }
     let info=Ut(await t.json());if(n(info))return null;let i=Wt(info.value.streamSettings??info.value.stream);`);
  src = once(src, 'return M(i)?i.value:null}catch{return null}finally{clearTimeout(t)}},be=async()=>{let e=await ye();',
    'return M(i)?i.value:null}catch(error){if(zhProbe===e&&error instanceof TypeError)r.onInterrupted("連線中斷，正在重試…");' +
    'return null}finally{clearTimeout(t);if(zhProbe===e)zhProbe=null}},be=async()=>{let e=await ye();');
  src = once(src, 'Me=()=>{if(_)return;_=!0,F++,B++,W.clear(),',
    'Me=()=>{if(_)return;_=!0,F++,B++,zhProbe?.abort(),zhProbe=null,W.clear(),');
  return src + '\n' + zhDeviceWatch + '\n';
}

module.exports = { patchDeviceSchema, patchDeviceServer, patchDeviceRuntime, patchDevicePanel, patchDeviceStream };
