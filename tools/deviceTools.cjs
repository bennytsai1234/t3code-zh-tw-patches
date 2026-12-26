// T3 starts its own pinned helpers. Apply these edits in their Node processes only, never to npm's files.
// This function is also embedded in the Linux SEA asset. Keep it self-contained.
function patchTool(file, source) {
  function replace(from, to) {
    if (source.split(from).length !== 2) throw Error('T3 Device: unexpected ' + file + ' at ' + from.slice(0, 50));
    source = source.replace(from, () => to);
  }

  // Only T3-owned Android sessions. A named app, an explicit shutdown and provider leases retain their semantics.
  const owned = 't.device.platform===`android`&&!t.lease&&/^t3-[a-f0-9]{24}$/.test(t.name)';
  if (file === 'session2.js') {
    replace('if(ur(t))return[];if(t.appProvenance',
      'if(!e.flags?.shutdown&&' + owned + ')return;if(ur(t))return[];if(t.appProvenance');
    replace('n=!e.explicitShutdown&&t.bootedByOpen===!0&&e.localFamily',
      'n=!e.explicitShutdown&&!(' + owned + ')&&t.bootedByOpen===!0&&e.localFamily');
  }
  if (file === 'interaction2.js') {
    // Report the actual foreground after a delivered tap. Keep the permission-dialog branch above this
    // one, and leave unexpected system UI / launcher escapes and pre-dispatch checks alone.
    const fail = 'throw new i(`COMMAND_FAILED`,`${t.command} ${t.targetLabel} left ${e.appBundleId} and foregrounded';
    replace(';' + fail, ';if(s.foregroundPackage===`com.android.settings`&&/^t3-[a-f0-9]{24}$/.test(e.name))' +
      '{return `Android Settings (${s.foregroundPackage}) is now in front of ${e.appBundleId}. Check the current screen before continuing.`}' + fail);
  }
  if (file === 'daemon-client-lifecycle.js') {
    // The CLI starts a separate Node daemon. Forward just T3's --import, without changing NODE_OPTIONS.
    replace('t.srcPath]:[t.distPath]', 't.srcPath]:[...process.execArgv.slice(0,2),t.distPath]');
  }
  if (file === 'middleware.js') {
    // The hub already keeps one watchdog per capture. It owns the viewer set, including other threads.
    // stop() closes only this capture. A subsequent ensure() waits for it and starts a fresh one.
    replace('watchdog = clock.setInterval(()=>{', `
      let idleSince = clock.now(), requests = 0;
      watchdog = clock.setInterval(() => {
        const peers = webRtcPublisher?.snapshot();
        if (clients.size || requests || captureRestarting || webRtcPublisherTask || peers?.peers ||
            peers?.signalingPending || opts.screenRecording?.active || sessionRecorder.isReplaying ||
            ["running", "paused"].includes(routePlayback.snapshot().status) ||
            deviceState.logcat.snapshot().subscribers || uploader.snapshot().active) {
          idleSince = clock.now();
        } else if (clock.now() - idleSince >= 5000) {
          void stop().catch(error => console.warn("Device stream cleanup failed", error));
          return;
        }`);
    replace('socket.onClose(()=>{', 'socket.onClose(()=>{ idleSince = clock.now();');
    replace('handleRequest,\n        attachWebSocket,\n        stop', `async handleRequest(req) {
          requests++;
          try { return await handleRequest(req); }
          finally { requests--; idleSince = clock.now(); }
        },
        attachWebSocket,
        stop`);
  }
  return source;
}

// Use synchronous hooks where available. The oldest supported Node (22.12) has asynchronous hooks only.
function transform(url, result) {
  const match = /\/node_modules\/(?:agent-device\/dist\/src\/(session2|interaction2|daemon-client-lifecycle)|expo-device-hub\/vendor\/serve-emu\/dist\/(middleware))\.js$/.exec(url);
  if (!match) return result;
  const file = (match[1] ?? match[2]) + '.js';
  return { ...result, source: patchTool(file, Buffer.from(result.source).toString('utf8')) };
}

function deviceImport() {
  const code = `import * as mod from 'node:module';
    ${patchTool}
    ${transform}
    if (mod.registerHooks) {
      mod.registerHooks({load(url, context, next) { return transform(url, next(url, context)); }});
    } else {
      const loader = patchTool + '\\n' + transform +
        '\\nexport async function load(url, context, next) { return transform(url, await next(url, context)); }';
      mod.register('data:text/javascript;base64,' + Buffer.from(loader).toString('base64'));
    }`;
  return 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
}

module.exports = { patchTool, deviceImport };
