// Appended to ownerWindow-C16ireSR: qC is the session client, ef tests None, C0t is the unavailable error,
// OM and FM provide authorization, BN performs authenticated requests, R1 wraps an async effect,
// q1 creates a generator effect, R0 reads an optional service, j creates a successful effect,
// and B0 provides a service. KN builds the environment atoms for ZZ, the app's atom runtime;
// mP is the atom registry context.
export { KN as zhAtomsFactory, ZZ as zhThinkingRuntime, mP as zhThinkingRegistryContext };
export const zhOptionToNullable = option => ef(option) ? null : option.value;
export const zhPending = j(undefined);

// Same shape as the module's own environment session-state request: the caller passes the prepared connection.
export function zhTranslateEffect(prepared, threadId, text) {
  return q1(function* () {
    const session = yield* R0(qC);
    if (ef(session)) return yield* new C0t();
    const signer = yield* R0(OM);
    const remoteAuthorization = yield* R0(FM);
    // BN passes the endpoint builder for the base URL of each attempt; a relay may move it when the
    // authorization is renewed. Sign and fetch the same URL, on the origin of the app's own session endpoint.
    let url = null;
    const result = yield* BN({
      prepared, signer, remoteAuthorization, group: "auth", method: "POST", timeoutMs: 18e4,
      url: endpoints => (url = new URL("/api/zh-tw/thinking", endpoints.session()).toString()),
      // A 401 is returned as a marker so BN renews a rejected DPoP authorization and retries once.
      isUnauthorizedResponse: result => result.zhUnauthorized === true,
      request: ({ headers }) => { const target = url; return R1(async signal => {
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
    }).pipe(B0(qC, session.value));
    if (result.zhUnauthorized) throw Error(result.error || "翻譯未通過環境驗證。");
    return result;
  });
}
