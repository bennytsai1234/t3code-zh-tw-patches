// Locates modules embedded in the Linux `t3` single executable. Each server module is one SEA asset, keyed by its
// file name (e.g. server-C0-zsrJx.mjs); asset record: u64 key length, key, u64 content length, content.
// Usage: node tools/seaAsset.cjs <t3> <key|server> <output.mjs>   writes one module, for inspection when porting.
const fs = require('fs');

function findAsset(exe, key) {
  const name = Buffer.from(key);
  const record = Buffer.concat([Buffer.alloc(8), name]);
  record.writeBigUInt64LE(BigInt(name.length));
  const at = exe.indexOf(record);
  if (at < 0 || exe.indexOf(record, at + 1) >= 0) throw Error(`找不到唯一的內嵌模組 ${key}。`);
  const start = at + record.length + 8;
  const size = Number(exe.readBigUInt64LE(at + record.length));
  if (start + size > exe.length) throw Error(`內嵌模組 ${key} 的長度超出執行檔。`);
  return { start, size, source: exe.subarray(start, start + size).toString('utf8') };
}

// The server module's key, found as a length-prefixed asset name.
function serverKey(exe) {
  const keys = new Set();
  for (const m of exe.toString('latin1').matchAll(/server-[\w-]{8}\.mjs/g)) {
    if (m.index >= 8 && exe.readBigUInt64LE(m.index - 8) === BigInt(m[0].length)) keys.add(m[0]);
  }
  if (keys.size !== 1) throw Error(`找不到唯一的內嵌伺服器模組（${[...keys].join(', ') || '沒有'}）。`);
  return [...keys][0];
}

module.exports = { findAsset, serverKey };
if (require.main === module) {
  const [input, key, output] = process.argv.slice(2);
  if (!output) throw Error('Usage: node tools/seaAsset.cjs <t3> <key|server> <output.mjs>');
  const exe = fs.readFileSync(input);
  const name = key === 'server' ? serverKey(exe) : key;
  const { size, source } = findAsset(exe, name);
  fs.writeFileSync(output, source);
  console.log(`已寫出 ${name} 到 ${output}（${size} 位元組）`);
}
