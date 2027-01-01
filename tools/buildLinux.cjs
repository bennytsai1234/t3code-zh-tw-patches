// Builds the Linux x64 runtime (npm `t3` package) from the official executable and the Windows build.
// Each patched Node SEA module replaces its asset at the same byte length. All other bytes stay identical.
// The web client ships beside the executable and matches the Windows server.asar client, so it is taken from the
// Windows zh-release.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { readClientFiles } = require('./asarRewrite');
const { patchServer, fitLength } = require('./serverThinking.cjs');
const { patchDeviceSchema, patchDeviceServer, patchDeviceSsh, patchDeviceRuntime } = require('./patchDevice.cjs');
const { findAsset, serverKey } = require('./seaAsset.cjs');
const { patchDelegateQuota } = require('./patchDelegateQuota.cjs');

const [linuxOrig, windowsOrig, windowsRelease, destination] = process.argv.slice(2);
if (!destination) throw Error('Usage: node tools/buildLinux.cjs <linux-orig> <windows-orig> <windows-zh-release> <output-directory>');
const supported = '0.1.18';
const officialT3 = '50835c62e81c30aa7b340d45792f1a5c91dfb29b188db2f5bb3f67505f884193';
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const output = path.resolve(destination);
if ([linuxOrig, windowsOrig, windowsRelease].some(p => path.resolve(p) === output)) throw Error('原始與輸出目錄必須不同。');

const exe = fs.readFileSync(path.join(linuxOrig, 't3'));
if (sha256(exe) !== officialT3) throw Error(`t3 並非 ${supported} 的官方 Linux x64 執行檔；請勿以已修改的執行檔重複套用。`);

const t3 = Buffer.from(exe);
function check(key, code) {
  const result = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: code, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw Error(`${key}: ${result.stderr}`);
}
function edit(key, transform) {
  const { start, size, source } = findAsset(exe, key);
  const patched = transform(source);
  check(key, patched);
  const { src, removed } = fitLength(patched, size);
  check(key, src);
  const bytes = Buffer.from(src);
  if (bytes.length !== size) throw Error(`${key} 補丁後的模組長度不符。`);
  bytes.copy(t3, start);
  console.log(`伺服器模組 ${key}：移除 ${removed} 個 @__PURE__ 註記，長度維持 ${size} 位元組，通過 V8 語法檢查。`);
}
edit(serverKey(exe), source => patchServer(patchDeviceServer(source),
  specifier => findAsset(exe, specifier.replace(/^\.\//, '')).source));
edit('model-DXvw9MEl.mjs', patchDeviceSchema);
edit('rawAsset-ZZY_I_6I.mjs', patchDeviceSsh);
edit('runtimeLayer-DV-cKz0p.mjs', source => patchDelegateQuota(patchDeviceRuntime(source, 'linux'), 'linux'));

// Client: the Linux files must match the Windows original before the Windows translation is used.
const originalClient = readClientFiles(path.join(windowsOrig, 'server.asar'));
const linuxClient = [];
(function walk(dir, rel) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(path.join(dir, entry.name), r);
    else linuxClient.push(r);
  }
})(path.join(linuxOrig, 'client'), '');
const differing = linuxClient.filter(r => !originalClient.get(r)?.equals(fs.readFileSync(path.join(linuxOrig, 'client', r))));
if (differing.length || linuxClient.length !== originalClient.size) throw Error(`Linux 前端與 Windows 官方前端不同：${differing.slice(0, 5).join(', ') || '檔案數不同'}`);
if (JSON.parse(fs.readFileSync(path.join(windowsRelease, 'patch-manifest.json'), 'utf8')).version !== supported) throw Error(`Windows 補丁成品不是 ${supported} 的建置。`);
const releaseClient = readClientFiles(path.join(windowsRelease, 'server.asar'));
if (releaseClient.size !== originalClient.size) throw Error('Windows 補丁前端檔案數與原版不同。');

// Keep any previous build intact until both archives and their external assets have passed verification.
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 't3'), t3, { mode: 0o755 });
const lines = [];
for (const [r, buf] of [...releaseClient].sort(([a], [b]) => (a < b ? -1 : 1))) {
  fs.mkdirSync(path.dirname(path.join(output, 'client', r)), { recursive: true });
  fs.writeFileSync(path.join(output, 'client', r), buf);
  lines.push(`${sha256(buf)}  client/${r}`);
}
fs.writeFileSync(path.join(output, 'SHA256SUMS'), `${sha256(t3)}  t3\n${lines.join('\n')}\n`);
fs.writeFileSync(path.join(output, 'patch-manifest.json'), JSON.stringify({ version: supported, platform: 'linux-x64', upstreamCommit: '54edf6af83e7', official: { t3: officialT3 }, hashes: { t3: sha256(t3) } }, null, 2) + '\n');
console.log(`前端：${linuxClient.length} 個檔案與 Windows 官方前端相同，已換成繁中版。`);
console.log(`已建置 ${output}`);
