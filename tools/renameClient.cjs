// Gives every web client module a new hashed file name derived from the patched contents.
// The server sends the modules listed in .vite/manifest.json as `immutable` for a year, so a patched module that keeps
// its official name leaves browsers on the previous translation. Modules import each other by name; renaming all of
// them with one tag keeps the whole set consistent. Names keep their length and the `name-XXXXXXXX.js` form that the
// server's cache rule matches.
// Usage: node tools/renameClient.cjs <in.asar> <out.asar>
const crypto = require('crypto');
const { readArchive, writeArchive } = require('./asarRewrite');

const PREFIX = 'apps/server/dist/client/';
const MODULE = /^(assets\/(?:.*\/)?)([^/]+-)([\w-]{8})\.js$/;
const TEXT = /\.(?:js|mjs|css|html|json|webmanifest)$/;
const hash = parts => {
  const h = crypto.createHash('sha256');
  for (const part of parts) h.update(part).update('\0');
  return h.digest('base64url');
};

// files: Map<path under client/, Buffer>. Returns the renamed paths and the files whose references changed.
function renameModules(files) {
  const modules = [...files.keys()].filter(p => MODULE.test(p)).sort();
  const tag = hash(modules.flatMap(p => [p, files.get(p)]));
  const names = new Map(), renames = new Map(), oldHashes = new Set();
  for (const p of modules) {
    const [, dir, stem, oldHash] = p.match(MODULE);
    const base = stem + oldHash + '.js', next = stem + hash([tag, p]).slice(0, 8) + '.js';
    if (names.has(base)) throw Error(`前端有同名模組，無法換名：${base}`);
    names.set(base, next);
    renames.set(p, dir + next);
    oldHashes.add(oldHash);
  }
  if (new Set(renames.values()).size !== renames.size || [...renames.values()].some(p => files.has(p))) throw Error('前端模組的新檔名重複。');
  const edits = new Map();
  for (const [p, buf] of files) {
    if (!TEXT.test(p)) continue;
    const src = buf.toString('utf8');
    // A reference is a whole file name: it starts after a quote, slash or other character that names do not use.
    // The manifest also uses `_<file name>` as the key of shared modules.
    const out = src.replace(/[\w.$@~+-]+-[\w-]{8}\.js(?![\w-])/g, name => names.get(name) ?? (names.has(name.slice(1)) && name[0] === '_' ? '_' + names.get(name.slice(1)) : name));
    for (const [, left] of out.matchAll(/(?=-([\w-]{8})\.js(?![\w-]))/g)) {
      if (oldHashes.has(left)) throw Error(`${p} 還有沒換到的模組檔名：-${left}.js`);
    }
    if (out !== src) edits.set(p, Buffer.from(out, 'utf8'));
  }
  return { renames, edits };
}

module.exports = { renameModules };

if (require.main === module) {
  const [input, output] = process.argv.slice(2);
  if (!output) throw Error('Usage: node tools/renameClient.cjs <in.asar> <out.asar>');
  const archive = readArchive(input);
  const files = new Map(archive.files.filter(([p]) => p.startsWith(PREFIX)).map(([p, entry]) => [p.slice(PREFIX.length), archive.read(entry)]));
  const { renames, edits } = renameModules(files);
  if (!renames.size) throw Error('找不到前端模組。');
  const full = map => new Map([...map].map(([p, value]) => [PREFIX + p, value]));
  writeArchive(input, output, full(edits), new Map([...renames].map(([from, to]) => [PREFIX + from, PREFIX + to])));
  console.log(`前端模組換新檔名：${renames.size} 個，更新 ${edits.size} 個檔案裡的引用。`);
}
