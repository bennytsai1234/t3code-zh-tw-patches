// Appended to utils-BRWZdN09: Nv is the session client, Hc tests None, Gie is the unavailable error,
// rk and Ck provide authorization, tM performs authenticated requests, me wraps an async effect,
// Pl creates a generator effect, zs reads an optional service, G creates a successful effect,
// and ur provides a service.
export const zhOptionToNullable = option => Hc(option) ? null : option.value;
export const zhPending = G(undefined);

// Same shape as the module's own environment session-state request: the caller passes the prepared connection.
export function zhTranslateEffect(prepared, threadId, text) {
  return Pl(function* () {
    const session = yield* zs(Nv);
    if (Hc(session)) return yield* new Gie();
    const signer = yield* zs(rk);
    const remoteAuthorization = yield* zs(Ck);
    // tM passes the endpoint builder for the base URL of each attempt; a relay may move it when the
    // authorization is renewed. Sign and fetch the same URL, on the origin of the app's own session endpoint.
    let url = null;
    const result = yield* tM({
      prepared, signer, remoteAuthorization, group: "auth", method: "POST", timeoutMs: 18e4,
      url: endpoints => (url = new URL("/api/zh-tw/thinking", endpoints.session()).toString()),
      // A 401 is returned as a marker so tM renews a rejected DPoP authorization and retries once.
      isUnauthorizedResponse: result => result.zhUnauthorized === true,
      request: ({ headers }) => { const target = url; return me(async signal => {
        const response = await globalThis.fetch(target, {
          method: "POST", headers: { ...headers, "content-type": "application/json" },
          credentials: prepared.httpAuthorization === null ? "include" : "omit",
          body: JSON.stringify({ threadId, text }), signal
        });
        const result = await response.json().catch(() => ({}));
        if (response.status === 401) return { zhUnauthorized: true, error: result.error };
        if (!response.ok) throw Error(result.error || "翻譯失敗。");
        return result;
      }); }
    }).pipe(ur(Nv, session.value));
    if (result.zhUnauthorized) throw Error(result.error || "翻譯未通過環境驗證。");
    return result;
  });
}
