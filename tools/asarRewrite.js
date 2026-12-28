// Rewrite an asar archive in place-style: keep the header layout (incl. unpacked
// flags), replace contents of selected files, recompute offsets and integrity.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const asar = require("@electron/asar");

const BLOCK = 4 * 1024 * 1024;

function integrity(buf) {
  const blocks = [];
  for (let i = 0; i < buf.length; i += BLOCK) blocks.push(crypto.createHash("sha256").update(buf.subarray(i, i + BLOCK)).digest("hex"));
  if (blocks.length === 0) blocks.push(crypto.createHash("sha256").update(Buffer.alloc(0)).digest("hex"));
  return { algorithm: "SHA256", hash: crypto.createHash("sha256").update(buf).digest("hex"), blockSize: BLOCK, blocks };
}

function listFiles(node, prefix, out, includeUnpacked = false) {
  for (const [name, entry] of Object.entries(node.files)) {
    const p = prefix ? prefix + "/" + name : name;
    if (entry.files) listFiles(entry, p, out, includeUnpacked);
    else if (!entry.link && (includeUnpacked || !entry.unpacked)) out.push([p, entry]);
  }
  return out;
}

function readArchive(file) {
  const { header, headerSize } = asar.getRawHeader(file);
  const data = fs.readFileSync(file);
  const base = 8 + headerSize;
  const read = (entry) => data.subarray(base + Number(entry.offset), base + Number(entry.offset) + entry.size);
  return { header, files: listFiles(header, "", []), read };
}

// The Linux client is a complete directory. Large files (fonts, Wasm, etc.) may
// live beside the Windows archive, but only entries declared in its header belong here.
function readClientFiles(file) {
  const { header, read } = readArchive(file);
  const prefix = "apps/server/dist/client/";
  const client = new Map();
  for (const [p, entry] of listFiles(header, "", [], true)) {
    if (!p.startsWith(prefix)) continue;
    // extractFile splits on the platform separator; archive paths always use "/".
    const data = entry.unpacked ? asar.extractFile(file, path.normalize(p)) : read(entry);
    if (entry.unpacked && (data.length !== entry.size ||
        crypto.createHash("sha256").update(data).digest("hex") !== entry.integrity?.hash)) {
      throw Error(`外部前端檔案校驗失敗：${p}`);
    }
    client.set(p.slice(prefix.length), data);
  }
  return client;
}

// Rename one file in place, keeping its position in the directory listing.
function renameEntry(header, from, to) {
  const parts = from.split("/"), name = parts.pop(), next = to.split("/").pop();
  let dir = header;
  for (const part of parts) dir = dir?.files?.[part];
  if (to !== [...parts, next].join("/")) throw new Error(`can only rename within a directory: ${from} -> ${to}`);
  if (!dir?.files?.[name]) throw new Error("not in archive: " + from);
  if (dir.files[next]) throw new Error("already in archive: " + to);
  dir.files = Object.fromEntries(Object.entries(dir.files).map(([key, entry]) => [key === name ? next : key, entry]));
}

// replacements: Map<path, Buffer>; renames: Map<path, new path in the same directory>. Both use the source paths.
function writeArchive(src, dest, replacements, renames = new Map()) {
  const { header, files, read } = readArchive(src);
  const chunks = [];
  let offset = 0;
  // Keep original data order (sorted by original offset) for stable layout.
  files.sort((a, b) => Number(a[1].offset) - Number(b[1].offset));
  // Identical files share one data region in the original archive; keep that sharing.
  const shared = new Map();
  for (const [p, entry] of files) {
    let buf = read(entry);
    if (replacements.has(p)) {
      buf = replacements.get(p);
      entry.integrity = integrity(buf);
      entry.size = buf.length;
      replacements.delete(p);
    } else {
      const key = entry.offset + ":" + entry.size;
      if (shared.has(key)) {
        entry.offset = shared.get(key);
        continue;
      }
      shared.set(key, String(offset));
    }
    entry.offset = String(offset);
    offset += buf.length;
    chunks.push(buf);
  }
  if (replacements.size) throw new Error("not in archive: " + [...replacements.keys()].join(", "));
  for (const [from, to] of renames) renameEntry(header, from, to);
  // Chromium pickle header, same as @electron/asar's writer.
  const json = JSON.stringify(header);
  const strBuf = Buffer.from(json, "utf8");
  const payloadSize = 4 + strBuf.length + ((4 - (strBuf.length % 4)) % 4);
  const inner = Buffer.alloc(4 + payloadSize);
  inner.writeUInt32LE(payloadSize, 0);
  inner.writeInt32LE(strBuf.length, 4);
  strBuf.copy(inner, 8);
  const outer = Buffer.alloc(8);
  outer.writeUInt32LE(4, 0);
  outer.writeUInt32LE(inner.length, 4);
  fs.writeFileSync(dest, Buffer.concat([outer, inner, ...chunks]));
}

function once(src, from, to) {
  const n = src.split(from).length - 1;
  if (n !== 1) throw Error(`Expected one pinned-version match, found ${n}: ${from.slice(0,100)}`);
  return src.replace(from, () => to);
}

module.exports = { readArchive, readClientFiles, writeArchive, once };
