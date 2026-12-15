const { once } = require('./asarRewrite');

// Keep the custom endpoint visible. Only the quota probe may treat this route as ChatGPT.
const guard = 'codexRoutesSpendNativeQuota=(e,t)=>e.requiresOpenaiAuth&&e.account?.type!==`apiKey`&&';
const native = 'routesToNativeOpenai(t)';
const local = 'e.account?.type===`chatgpt`&&codexRouteBaseUrl(t)===`http://127.0.0.1:41873/codex`';

function patchCodexUsage(source) {
  return once(source, guard + native, guard + '(' + native + '||' + local + ')');
}

module.exports = { patchCodexUsage };
