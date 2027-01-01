const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { readArchive, writeArchive, once } = require('./asarRewrite');
const { patchCodexUsage } = require('./patchCodexUsage.cjs');
const { patchDelegateQuota } = require('./patchDelegateQuota.cjs');
const { patchDeviceSchema, patchDeviceServer, patchDeviceSsh, patchDeviceRuntime, patchDevicePanel, patchDeviceStream } = require('./patchDevice.cjs');
const { patchExpandedReasoningRenderer } = require('./patchThinkingRender.cjs');
const { patchServer } = require('./serverThinking.cjs');
const { bundleMarkdownParser } = require('./markdownParser.cjs');
const [input, output] = process.argv.slice(2);
if (!input || !output) throw Error('Usage: node patchThinking.cjs <input-server.asar> <output-server.asar>');
const archive = readArchive(input);
const replacements = new Map();
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
function edit(pattern, transform) {
  const matches = archive.files.filter(([p]) => pattern.test(p));
  if (matches.length !== 1) throw Error(`Expected one module ${pattern}, got ${matches.length}`);
  const [p, entry] = matches[0];
  const source = transform(archive.read(entry).toString('utf8'));
  const checked = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: source, encoding: 'utf8' });
  if (checked.status !== 0) throw Error(`${p}: ${checked.stderr}`);
  replacements.set(p, Buffer.from(source));
}
edit(/^apps\/server\/dist\/CodexManagedErrors-DnCdW60-\.mjs$/, patchCodexUsage);
edit(/^apps\/server\/dist\/settings-BKXS4M28\.mjs$/, patchDeviceSchema);
edit(/^apps\/server\/dist\/rawAsset-8wogqrpV\.mjs$/, patchDeviceSsh);
edit(/^apps\/server\/dist\/runtimeLayer-JFlj00pm\.mjs$/, src => patchDelegateQuota(patchDeviceRuntime(src, 'windows'), 'windows'));
edit(/\/client\/assets\/PierreEntryIcon-DWjsIoyw\.js$/, patchDevicePanel);
edit(/\/client\/assets\/DeviceStreamView-Tn3k2RN6\.js$/, patchDeviceStream);
// Translation route in the server module; modules it borrows from are read beside it.
edit(/^apps\/server\/dist\/server\.mjs$/, src => patchServer(patchDeviceServer(src), specifier => {
  const name = 'apps/server/dist/' + specifier.replace(/^\.\//, '');
  const entry = archive.files.find(([p]) => p.replace(/\\/g, '/').endsWith(name));
  if (!entry) throw Error(`找不到 ${name}`);
  return archive.read(entry[1]).toString('utf8');
}));
// Environment-scoped request through the app's authenticated client (Bearer or DPoP, with nonce renewal).
edit(/\/client\/assets\/ownerWindow-yERPV0Qm\.js$/, src => src + '\n' + read('thinking-runtime.inc.js'));
// Wraps one Markdown render in ZhThinking: `value` is the text expression in `from`, `raw` the untranslated text,
// and `render` how the translated `text` replaces `value`.
function thinking(src, from, { value, raw = value, render = 'text', props }) {
  if (from.split(`text:${value}`).length !== 2) throw Error(`Expected one text value in ${from.slice(0, 80)}`);
  return once(src, from, `(0,Z.jsx)(ZhThinking,{${props},text:${raw},render:text=>${from.replace(`text:${value}`, `text:${render}`)}})`);
}
edit(/\/client\/assets\/ReadOnlyThreadTimeline-MHu2wcTA\.js$/, src => {
  // Separate names from the timeline module's imports avoid its local shadowing.
  src = ['import { zhTranslateEffect, zhAtomsFactory, zhOptionToNullable, zhPending, zhThinkingRegistryContext, zhThinkingRuntime } from "./ownerWindow-yERPV0Qm.js";',
    'const zhEnvironmentAtoms = zhAtomsFactory(zhThinkingRuntime);', ''].join('\n') + src;
  const thinkingLabel = name => '_m(a({$_hash:`' + (name === 'Thinking' ? '946012c2d263ccd3' : 'e9425ec49c42b470') + '`,$_tree:`' + name + '`}))';
  // Activity row.
  src = thinking(src, `(0,Z.jsx)(Tu,{inline:!0,text:C,cwd:r.markdownCwd,parseRawHtml:!1,extensions:n.active?${thinkingLabel('Thinking')}:${thinkingLabel('Thought')}})`,
    { value: 'C', raw: 'n.entry.detail??c', render: 'mm(text)', props: 'active:n.active,environmentId:r.activeThreadEnvironmentId,threadId:r.threadRef?.threadId' });
  // Collapsed work group: its latest thought as the summary label.
  src = thinking(src, `(0,Z.jsx)(Tu,{inline:!0,text:As(e),cwd:r.markdownCwd,parseRawHtml:!1,extensions:${thinkingLabel('Thought').slice(0, -1)},\`text\`)})`,
    { value: 'As(e)', raw: 'n.thought.detail??``', render: 'As(Eo(text,mm))', props: 'active:n.active,environmentId:r.activeThreadEnvironmentId,threadId:r.threadRef?.threadId' });
  // Tool row in progress or completed as a thought.
  src = thinking(src, `(0,Z.jsx)(Tu,{inline:!0,text:L,cwd:o.markdownCwd,parseRawHtml:!1,extensions:n.toolLifecycleStatus===\`inProgress\`?${thinkingLabel('Thinking').replace('a(', 'c(')}:${thinkingLabel('Thought').replace('a(', 'c(')}})`,
    { value: 'L', raw: 'n.detail??I', render: 'mm(text)', props: 'active:n.toolLifecycleStatus===`inProgress`,environmentId:o.activeThreadEnvironmentId,threadId:o.threadRef?.threadId' });
  // Quoted thought from a source thread.
  src = thinking(src, '(0,Z.jsx)(Tu,{text:l.text,cwd:e.cwd,threadRef:{environmentId:e.environmentId,threadId:e.projectedItem.sourceThreadId},lineBreaks:!0})',
    { value: 'l.text', props: 'environmentId:e.environmentId,threadId:e.projectedItem.sourceThreadId' });
  src = patchExpandedReasoningRenderer(src);
  // Omit only the selection toolbar's optional action. The message player also
  // uses the speech offsets below for click-to-seek during playback.
  src = once(src, 'Es=(l||d||xr)&&vn?(0,Z.jsx)(C1,', 'Es=(l||d)&&vn?(0,Z.jsx)(C1,');
  src = once(src, '...d?{onAskInSideChat:d}:{},...xr?{readFromHere:xr}:{}', '...d?{onAskInSideChat:d}:{}');
  // The native player and its click-to-seek handler both use the original Markdown for this row.
  if (!src.includes('t as ef}from"./readAloud-') || !src.includes('o=`${r.routeThreadKey}:${n.message.id}`') ||
      !src.includes('x=r.readAloudEnabled&&!c') || !src.includes('h=Bx(o,a,i)')) {
    throw Error('找不到回覆朗讀狀態或訊息識別碼。');
  }
  src = thinking(src, '(0,Z.jsx)(Tu,{text:u,speechOffsets:x,renderInsights:!0,previewMarkdownFences:!0,cwd:S,agentDirectories:C,threadRef:w,isStreaming:T,streamingId:E,lineBreaks:D,skills:r.skills,headingLevelOffset:3,onUseArtifactTemplate:r.onUseArtifactTemplate,onRunShellCommand:r.onRunShellCommand,onImageExpand:r.onImageExpand,mediaSizes:n.message.mediaSizes})',
    { value: 'u', props: 'kind:"response",active:T,speechId:x?o:void 0,environmentId:w?.environmentId,threadId:w?.threadId' });
  return src + '\n' + read('thinking-request.inc.js') + '\n' + bundleMarkdownParser() + '\n' + read('response-markdown.inc.js') + '\n' + read('thinking-client.inc.js');
});
writeArchive(input, output, replacements);
console.log('思考與回覆翻譯：已修改後端、環境授權傳輸與顯示接點，通過 V8 語法檢查。');
console.log('裝置：已套用背景操作、串流重連與工作階段清理，通過 V8 語法檢查。');
