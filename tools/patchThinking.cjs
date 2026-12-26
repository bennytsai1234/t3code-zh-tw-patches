const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { readArchive, writeArchive, once } = require('./asarRewrite');
const { patchCodexUsage } = require('./patchCodexUsage.cjs');
const { patchDeviceSchema, patchDeviceServer, patchDeviceRuntime, patchDevicePanel, patchDeviceStream } = require('./patchDevice.cjs');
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
edit(/^apps\/server\/dist\/CodexHomeLayout-DW8a7EJ-\.mjs$/, patchCodexUsage);
edit(/^apps\/server\/dist\/src-6gDrsSmJ\.mjs$/, patchDeviceSchema);
edit(/^apps\/server\/dist\/runtimeLayer-DqZL6Unq\.mjs$/, src => patchDeviceRuntime(src, 'windows'));
edit(/\/client\/assets\/main-B7818G9c\.js$/, patchDevicePanel);
edit(/\/client\/assets\/DeviceStreamView-DJ_uQi5U\.js$/, patchDeviceStream);
// Translation route in the server module; modules it borrows from are read beside it.
edit(/^apps\/server\/dist\/server-[\w-]+\.mjs$/, src => patchServer(patchDeviceServer(src), specifier => {
  const name = 'apps/server/dist/' + specifier.replace(/^\.\//, '');
  const entry = archive.files.find(([p]) => p.replace(/\\/g, '/').endsWith(name));
  if (!entry) throw Error(`找不到 ${name}`);
  return archive.read(entry[1]).toString('utf8');
}));
// Environment-scoped request through the app's authenticated client (Bearer or DPoP, with nonce renewal).
edit(/\/client\/assets\/ownerWindow-C16ireSR\.js$/, src => src + '\n' + read('thinking-runtime.inc.js'));
// Wraps one Markdown render in ZhThinking: `value` is the text expression in `from`, `raw` the untranslated text,
// and `render` how the translated `text` replaces `value`.
function thinking(src, from, { value, raw = value, render = 'text', props }) {
  if (from.split(`text:${value}`).length !== 2) throw Error(`Expected one text value in ${from.slice(0, 80)}`);
  return once(src, from, `(0,Z.jsx)(ZhThinking,{${props},text:${raw},render:text=>${from.replace(`text:${value}`, `text:${render}`)}})`);
}
edit(/\/client\/assets\/ReadOnlyThreadTimeline-BCtL8Kp0\.js$/, src => {
  // Separate names from the timeline module's imports avoid its local shadowing.
  src = ['import { zhTranslateEffect, zhAtomsFactory, zhOptionToNullable, zhPending, zhThinkingRegistryContext, zhThinkingRuntime } from "./ownerWindow-C16ireSR.js";',
    'const zhEnvironmentAtoms = zhAtomsFactory(zhThinkingRuntime);', ''].join('\n') + src;
  const thinkingLabel = name => 'gf(a({$_hash:`' + (name === 'Thinking' ? '946012c2d263ccd3' : 'e9425ec49c42b470') + '`,$_tree:`' + name + '`}))';
  // Activity row.
  src = thinking(src, `(0,Z.jsx)(ol,{inline:!0,text:mf(n.entry.detail??c),cwd:r.markdownCwd,parseRawHtml:!1,extensions:n.active?${thinkingLabel('Thinking')}:${thinkingLabel('Thought')}})`,
    { value: 'mf(n.entry.detail??c)', raw: 'n.entry.detail??c', render: 'mf(text)', props: 'active:n.active,environmentId:r.activeThreadEnvironmentId,threadId:r.threadRef?.threadId' });
  // Collapsed work group: its latest thought as the summary label.
  src = thinking(src, `(0,Z.jsx)(ol,{inline:!0,text:Fo(e),cwd:r.markdownCwd,parseRawHtml:!1,extensions:${thinkingLabel('Thought').slice(0, -1)},\`text\`)})`,
    { value: 'Fo(e)', raw: 'n.thought.detail??``', render: 'Fo(Eo(mf(text)))', props: 'active:n.active,environmentId:r.activeThreadEnvironmentId,threadId:r.threadRef?.threadId' });
  // Tool row in progress or completed as a thought.
  src = thinking(src, `(0,Z.jsx)(ol,{inline:!0,text:mf(n.detail??F),cwd:o.markdownCwd,parseRawHtml:!1,extensions:n.toolLifecycleStatus===\`inProgress\`?${thinkingLabel('Thinking').replace('a(', 'c(')}:${thinkingLabel('Thought').replace('a(', 'c(')}})`,
    { value: 'mf(n.detail??F)', raw: 'n.detail??F', render: 'mf(text)', props: 'active:n.toolLifecycleStatus===`inProgress`,environmentId:o.activeThreadEnvironmentId,threadId:o.threadRef?.threadId' });
  // Quoted thought from a source thread.
  src = thinking(src, '(0,Z.jsx)(ol,{text:s.text,cwd:e.cwd,threadRef:{environmentId:e.environmentId,threadId:e.projectedItem.sourceThreadId},lineBreaks:!0})',
    { value: 's.text', props: 'environmentId:e.environmentId,threadId:e.projectedItem.sourceThreadId' });
  src = patchExpandedReasoningRenderer(src);
  // AI response body.
  src = thinking(src, '(0,Z.jsx)(ol,{text:c,renderInsights:!0,previewMarkdownFences:!0,cwd:y,agentDirectories:b,threadRef:x,isStreaming:S,streamingId:C,lineBreaks:w,skills:r.skills,headingLevelOffset:3,onUseArtifactTemplate:r.onUseArtifactTemplate,onRunShellCommand:r.onRunShellCommand,onImageExpand:r.onImageExpand,mediaSizes:n.message.mediaSizes})',
    { value: 'c', props: 'kind:"response",active:S,environmentId:x?.environmentId,threadId:x?.threadId' });
  return src + '\n' + read('thinking-request.inc.js') + '\n' + bundleMarkdownParser() + '\n' + read('response-markdown.inc.js') + '\n' + read('thinking-client.inc.js');
});
writeArchive(input, output, replacements);
console.log('思考與回覆翻譯：已修改後端、環境授權傳輸與顯示接點，通過 V8 語法檢查。');
console.log('裝置：已套用背景操作、串流重連與工作階段清理，通過 V8 語法檢查。');
