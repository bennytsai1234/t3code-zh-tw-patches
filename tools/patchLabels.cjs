// Translate final rendered labels, preserving values used by selection and dispatch.
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');
const walk = require('acorn-walk');
const { readArchive, writeArchive } = require('./asarRewrite');
const { spawnSync } = require('child_process');
const [input, output] = process.argv.slice(2);
const labels = JSON.parse(fs.readFileSync(path.join(__dirname, '../translations/display-labels.json'), 'utf8'));
const archive = readArchive(input), replacements = new Map();
let total = 0;
// Version-pinned modules; a missing one means the chunk names changed.
const pinned = new Set(['ProviderModelPicker', 'SettingsPanels', 'ownerWindow', 'ChatView', 'VoiceInputSetup']);
for (const [file, entry] of archive.files) {
  if (!/\/client\/assets\/.*\.js$/.test(file) || /\/(?:dist-|chunk-|runtime-|index-|katex|cytoscape|mermaid)/.test(file)) continue;
  let src = archive.read(entry).toString('utf8');
  const settings = /\/SettingsPanels-uGbboyGu\.js$/.test(file);
  if (settings) pinned.delete('SettingsPanels');
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module' });
  const edits = [];
  walk.fullAncestor(ast, (node, _, ancestors) => {
    // Text labels inside JSX child arrays (e.g. [option.label, defaultBadge]).
    if (node.type === 'MemberExpression' && ['label','description','effortLabel'].includes(node.property.name)) {
      const array = ancestors[ancestors.length - 2];
      const property = ancestors[ancestors.length - 3];
      const object = ancestors[ancestors.length - 4];
      const call = ancestors[ancestors.length - 5];
      if (array?.type === 'ArrayExpression' && property?.type === 'Property' &&
          (property.key.name ?? property.key.value) === 'children' && object?.type === 'ObjectExpression' &&
          call?.type === 'CallExpression' && call.arguments[1] === object &&
          /\.jsxs?\)?$/.test(src.slice(call.callee.start, call.callee.end))) {
        edits.push({start:node.start,end:node.end,text:`zhDisplayLabel(${src.slice(node.start,node.end)})`});
      }
    }
    if (node.type !== 'Property' || node.computed) return;
    const key = node.key.name ?? node.key.value;
    if (!['children', 'aria-label', 'title'].includes(key)) return;
    const parent = ancestors[ancestors.length - 2];
    const call = ancestors[ancestors.length - 3];
    if (parent?.type !== 'ObjectExpression' || call?.type !== 'CallExpression' || call.arguments[1] !== parent) return;
    const callee = src.slice(call.callee.start, call.callee.end);
    if (!/\.jsxs?\)?$/.test(callee)) return;
    const value = node.value;
    if ((key === 'children' && settings && ['Identifier', 'MemberExpression'].includes(value.type)) ||
        (key !== 'children' && ['Identifier','MemberExpression'].includes(value.type)) ||
        (value.type === 'MemberExpression' && ['label', 'displayLabel', 'optionLabel', 'effortLabel', 'title', 'description'].includes(value.property.name))) {
      edits.push({ start: value.start, end: value.end, text: `zhDisplayLabel(${src.slice(value.start, value.end)})` });
    }
  });
  // These getters only turn selected items into the trigger and summary text, not option values.
  if (/\/ProviderModelPicker-CWMxNtgp\.js$/.test(file)) {
    const getters = [...src.matchAll(/function [\w$]+\(e\)\{return e\.(?:label|fullLabel)\}/g)];
    if (getters.length !== 4) throw Error('找不到模型選擇器的四個標籤函式。');
    for (const match of getters) {
      const value = match[0].includes('e.fullLabel') ? 'e.fullLabel' : 'e.label';
      const start = match.index + match[0].indexOf(value);
      edits.push({ start, end: start + value.length, text: `zhDisplayLabel(${value})` });
    }
    pinned.delete('ProviderModelPicker');
  }
  const pinnedEdit = (from, text, message) => {
    if (src.split(from).length !== 2) throw Error(message);
    const start = src.indexOf(from);
    edits.push({ start, end: start + from.length, text });
  };
  if (/\/VoiceInputSetup-DV6O3Dzy\.js$/.test(file)) {
    // Intl resolves a bare zh to Simplified Chinese. Keep the stored locale and language IDs intact.
    pinnedEdit('new Intl.DisplayNames([t],{type:`language`})', 'new Intl.DisplayNames([t===`zh`?`zh-TW`:t],{type:`language`})', '找不到語音設定的語言名稱。');
    pinned.delete('VoiceInputSetup');
  }
  if (/\/ownerWindow-yERPV0Qm\.js$/.test(file)) {
    pinnedEdit('let{label:h}=m,g=n.provider===\x60codex\x60', 'let{label:zhOptionLabel}=m,h=zhDisplayLabel(zhOptionLabel),g=n.provider===\x60codex\x60', '找不到模型選項的最終顯示標籤。');
    // The helper returns the server's option label for the composer trigger, menu rows and summaries; display-only.
    pinnedEdit('return e.options.find(e=>e.id===r)?.label??', 'return zhDisplayLabel(e.options.find(e=>e.id===r)?.label)??', '找不到選項標籤的回傳位置。');
    pinnedEdit('zh:{native:\x60中文（简体）\x60,english:\x60Chinese (Simplified)\x60}', 'zh:{native:\x60繁體中文\x60,english:\x60Chinese (Traditional)\x60}', '找不到官方中文語系標籤。');
    // Traditional Chinese system locales fall back to the zh catalog, which the build converts to Taiwan usage.
    pinnedEdit('return a||Jee.test(n)?a:t.find(e=>e.toLowerCase()===r)}', 'return a??t.find(e=>e.toLowerCase()===r)}', '找不到系統語系比對位置。');
    pinnedEdit('language:L.pipe(W(M(\x60en\x60)))', 'language:L.pipe(W(M(\x60system\x60)))', '找不到用戶端的預設語系設定。');
    pinned.delete('ownerWindow');
  }
  if (/\/ChatView-C7QGXF8Z\.js$/.test(file)) {
    for (const [from, text] of [
      ['className:\x60max-w-24 truncate\x60,children:d}', 'className:\x60max-w-24 truncate\x60,children:zhDisplayLabel(d)}'],
      ['className:\x60max-w-24 truncate text-xs\x60,children:f}', 'className:\x60max-w-24 truncate text-xs\x60,children:zhDisplayLabel(f)}']
    ]) {
      if (src.split(from).length !== 2) throw Error('找不到輸入框的模型選項標籤。');
      const start = src.indexOf(from);
      edits.push({ start, end: start + from.length, text });
    }
    // Heading of the model menu's effort column: the server's option label, e.g. "Effort".
    const heading = 'context:\x60heading for reasoning effort levels\x60})),t[4]=s,t[5]=n,t[6]=c):c=t[6];let l;t[7]===c?l=t[8]:(l=(0,$.jsx)(\x60span\x60,{dir:\x60auto\x60,className:\x60max-w-2/3 shrink-0 truncate text-muted-foreground\x60,children:c})';
    if (src.split(heading).length !== 2) throw Error('找不到模型選單的思考程度欄標題。');
    const headingStart = src.indexOf(heading) + heading.length - 'children:c})'.length;
    edits.push({ start: headingStart, end: headingStart + 'children:c'.length, text: 'children:zhDisplayLabel(c)' });
    pinned.delete('ChatView');
  }
  if (!edits.length) continue;
  edits.sort((a,b) => b.start-a.start);
  for (const e of edits) src = src.slice(0,e.start)+e.text+src.slice(e.end);
  src += `\nconst zhDisplayLabels=${JSON.stringify(labels)};\nfunction zhDisplayLabel(value){return typeof value==="string"&&Object.hasOwn(zhDisplayLabels,value)?zhDisplayLabels[value]:value;}\n`;
  const result = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: src, encoding: 'utf8' });
  if (result.status !== 0) throw Error(result.stderr);
  replacements.set(file, Buffer.from(src));
  total += edits.length;
}
if (pinned.size) throw Error(`找不到版本限定的顯示模組：${[...pinned].join(', ')}`);
writeArchive(input, output, replacements);
console.log(`顯示標籤：${total} 個顯示接點；模型 ID、選項值及比對值維持原文。`);
