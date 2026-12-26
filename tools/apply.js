// node apply.js <in.asar> <out.asar> <dictDir> [extractedDir]
// Translates client assets from in.asar and writes out.asar.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { readArchive, writeArchive } = require("./asarRewrite");
const { loadDict, translateFile, translateCatalog, collectLogicStrings } = require("./translate");

const [inAsar, outAsar, dictDir] = process.argv.slice(2);
const PREFIX = "apps/server/dist/client/assets/";
const { files, read } = readArchive(inAsar);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "t3zh-"));
const targets = [];
for (const [p, entry] of files) {
  if (!p.startsWith(PREFIX) || !p.endsWith(".js")) continue;
  const local = path.join(tmp, p.slice(PREFIX.length));
  fs.mkdirSync(path.dirname(local), { recursive: true });
  fs.writeFileSync(local, read(entry));
  targets.push([p, local]);
}
const dict = loadDict(dictDir);
const logic = collectLogicStrings(targets.map((t) => t[1]));
const stats = { used: new Set(), edits: 0 };
const repl = new Map();
// Detect catalogs by their exported message keys. A locale can also have a MathJax data module.
const localeOf = p => /\/([a-z]{2}(?:-[A-Z]{2})?)-[\w-]{8}\.js$/.exec(p)?.[1];
const catalogs = Map.groupBy(targets.filter(([p, local]) =>
  localeOf(p) && / as [0-9a-f]{16}\b/.test(fs.readFileSync(local, "utf8").slice(-200))), ([p]) => localeOf(p));
const englishCatalogs = catalogs.get("en") ?? [], chineseCatalogs = catalogs.get("zh") ?? [];
if (englishCatalogs.length !== 1 || chineseCatalogs.length !== 1) {
  throw new Error("找不到官方介面的英文或中文詞庫。");
}
const englishCatalog = englishCatalogs[0], chineseCatalog = chineseCatalogs[0][0];
for (const [p, local] of targets) {
  if (p !== chineseCatalog && catalogs.has(localeOf(p))) continue;
  // Preserve the official Chinese catalog's keys and rich messages, with project terms taking precedence.
  const out = p === chineseCatalog
    ? translateCatalog(englishCatalog[1], local, dict, stats)
    : translateFile(local, dict, logic, stats);
  if (out == null) continue;
  // V8 syntax check (the browser's parser), not just acorn.
  const check = spawnSync(process.execPath, ["--input-type=module", "--check"], { input: out, encoding: "utf8" });
  if (check.status !== 0) throw new Error(`syntax error after translating ${p}:\n${check.stderr.slice(0, 600)}`);
  repl.set(p, Buffer.from(out, "utf8"));
}
fs.rmSync(tmp, { recursive: true });
const changedFiles = repl.size;
writeArchive(inAsar, outAsar, repl);
const unused = [...dict.keys()].filter((k) => !stats.used.has(k));
console.log(`dict ${dict.size}, used ${stats.used.size}, edits ${stats.edits}, files ${changedFiles}`);
if (unused.length) console.log("unused:", unused.map((u) => JSON.stringify(u)).join(" "));
