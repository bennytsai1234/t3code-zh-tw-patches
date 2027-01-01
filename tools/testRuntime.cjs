// Extract the installed format into a disposable directory for server-side tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function unpackRuntime(runtime, folder) {
  const exe = fs.readFileSync(path.join(runtime, 't3'));
  const raw = exe.toString('latin1');
  // Each SEA asset has two little-endian lengths, for its key and contents.
  for (const match of raw.matchAll(/\.mjs/g)) {
    const key = raw.slice(match.index - 100, match.index + 4).match(/[\w-]+\.mjs$/)?.[0];
    if (!key) continue;
    const offset = match.index + 4 - key.length - 8;
    if (exe.readBigUInt64LE(offset) !== BigInt(key.length)) continue;
    const start = offset + 16 + key.length;
    const length = Number(exe.readBigUInt64LE(start - 8));
    assert.ok(start + length <= exe.length);
    fs.writeFileSync(path.join(folder, key), exe.subarray(start, start + length));
  }
  fs.symlinkSync(path.resolve(runtime, 'node_modules'), path.join(folder, 'node_modules'), 'dir');
}

module.exports = { unpackRuntime };
