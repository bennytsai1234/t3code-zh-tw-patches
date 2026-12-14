// Appended to diffRendering-C4CKImKg: V9 is the session client, uf tests None, q_t is the unavailable error,
// sM and mM provide authorization, aN performs authenticated requests, C1 wraps an async effect,
// N1 creates a generator effect, S0 reads an optional service, M creates a successful effect,
// and w0 provides a service. c1t builds the environment atoms for MZ, the app's atom runtime;
// xN is the atom registry context.
export { c1t as zhAtomsFactory, MZ as zhThinkingRuntime, xN as zhThinkingRegistryContext };
export const zhOptionToNullable = option => uf(option) ? null : option.value;
export const zhPending = M(undefined);

// Same shape as the module's own environment session-state request: the caller passes the prepared connection.
export function zhTranslateEffect(prepared, threadId, text) {
  return N1(function* () {
    const session = yield* S0(V9);
    if (uf(session)) return yield* new q_t();
    const signer = yield* S0(sM);
    const remoteAuthorization = yield* S0(mM);
    // aN passes the endpoint builder for the base URL of each attempt; a relay may move it when the
    // authorization is renewed. Sign and fetch the same URL, on the origin of the app's own session endpoint.
    let url = null;
    const result = yield* aN({
      prepared, signer, remoteAuthorization, group: "auth", method: "POST", timeoutMs: 18e4,
      url: endpoints => (url = new URL("/api/zh-tw/thinking", endpoints.session()).toString()),
      // A 401 is returned as a marker so aN renews a rejected DPoP authorization and retries once.
      isUnauthorizedResponse: result => result.zhUnauthorized === true,
      request: ({ headers }) => { const target = url; return C1(async signal => {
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
    }).pipe(w0(V9, session.value));
    if (result.zhUnauthorized) throw Error(result.error || "翻譯未通過環境驗證。");
    return result;
  });
}
