// Appended to diffRendering-DymrpUg7: Z9 is the session client, pf tests None, qht is the unavailable error,
// mM and xM provide authorization, bN performs authenticated requests, F1 wraps an async effect,
// W1 creates a generator effect, M0 reads an optional service, M creates a successful effect,
// and P0 provides a service. cgt builds the environment atoms for IZ, the app's atom runtime;
// IN is the atom registry context.
export { cgt as zhAtomsFactory, IZ as zhThinkingRuntime, IN as zhThinkingRegistryContext };
export const zhOptionToNullable = option => pf(option) ? null : option.value;
export const zhPending = M(undefined);

// Same shape as the module's own environment session-state request: the caller passes the prepared connection.
export function zhTranslateEffect(prepared, threadId, text) {
  return W1(function* () {
    const session = yield* M0(Z9);
    if (pf(session)) return yield* new qht();
    const signer = yield* M0(mM);
    const remoteAuthorization = yield* M0(xM);
    // bN passes the endpoint builder for the base URL of each attempt; a relay may move it when the
    // authorization is renewed. Sign and fetch the same URL, on the origin of the app's own session endpoint.
    let url = null;
    const result = yield* bN({
      prepared, signer, remoteAuthorization, group: "auth", method: "POST", timeoutMs: 18e4,
      url: endpoints => (url = new URL("/api/zh-tw/thinking", endpoints.session()).toString()),
      // A 401 is returned as a marker so bN renews a rejected DPoP authorization and retries once.
      isUnauthorizedResponse: result => result.zhUnauthorized === true,
      request: ({ headers }) => { const target = url; return F1(async signal => {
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
    }).pipe(P0(Z9, session.value));
    if (result.zhUnauthorized) throw Error(result.error || "翻譯未通過環境驗證。");
    return result;
  });
}
