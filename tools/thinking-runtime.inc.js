// Appended to ownerWindow-yERPV0Qm: aD is the session client, Kd tests None, kvt is the unavailable error,
// vj and Tj provide authorization, RN performs authenticated requests, M1 wraps an async effect,
// H1 creates a generator effect, N0 reads an optional service, M creates a successful effect,
// and F0 provides a service. WN builds the environment atoms for EQ, the app's atom runtime;
// hP is the atom registry context.
export { WN as zhAtomsFactory, EQ as zhThinkingRuntime, hP as zhThinkingRegistryContext };
export const zhOptionToNullable = option => Kd(option) ? null : option.value;
export const zhPending = M(undefined);

// Same shape as the module's own environment session-state request: the caller passes the prepared connection.
export function zhTranslateEffect(prepared, threadId, text) {
  return H1(function* () {
    const session = yield* N0(aD);
    if (Kd(session)) return yield* new kvt();
    const signer = yield* N0(vj);
    const remoteAuthorization = yield* N0(Tj);
    // RN passes the endpoint builder for the base URL of each attempt; a relay may move it when the
    // authorization is renewed. Sign and fetch the same URL, on the origin of the app's own session endpoint.
    let url = null;
    const result = yield* RN({
      prepared, signer, remoteAuthorization, group: "auth", method: "POST", timeoutMs: 18e4,
      url: endpoints => (url = new URL("/api/zh-tw/thinking", endpoints.session()).toString()),
      // A 401 is returned as a marker so RN renews a rejected DPoP authorization and retries once.
      isUnauthorizedResponse: result => result.zhUnauthorized === true,
      request: ({ headers }) => { const target = url; return M1(async signal => {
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
    }).pipe(F0(aD, session.value));
    if (result.zhUnauthorized) throw Error(result.error || "翻譯未通過環境驗證。");
    return result;
  });
}
