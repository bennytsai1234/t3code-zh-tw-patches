const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { readArchive, writeArchive } = require('./asarRewrite');
const { patchExpandedReasoningRenderer } = require('./patchThinkingRender.cjs');
const { patchServer } = require('./serverThinking.cjs');
const { bundleMarkdownParser } = require('./markdownParser.cjs');
const [input, output] = process.argv.slice(2);
if (!input || !output) throw Error('Usage: node patchThinking.cjs <input-server.asar> <output-server.asar>');
const archive = readArchive(input);
const replacements = new Map();
function once(src, from, to) {
  const n = src.split(from).length - 1;
  if (n !== 1) throw Error(`Expected one pinned-version match, found ${n}: ${from.slice(0,100)}`);
  return src.replace(from, () => to);
}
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
// Translation route in the server module; modules it borrows from are read beside it.
edit(/^apps\/server\/dist\/server-[\w-]+\.mjs$/, src => patchServer(src, specifier => {
  const name = 'apps/server/dist/' + specifier.replace(/^\.\//, '');
  const entry = archive.files.find(([p]) => p.replace(/\\/g, '/').endsWith(name));
  if (!entry) throw Error(`找不到 ${name}`);
  return archive.read(entry[1]).toString('utf8');
}));
// Environment-scoped request through the app's authenticated client (Bearer or DPoP, with nonce renewal).
edit(/\/client\/assets\/diffRendering-DymrpUg7\.js$/, src => src + '\n' + read('thinking-runtime.inc.js'));
// Wraps one Markdown render in ZhThinking: `value` is the text expression in `from`, `raw` the untranslated text,
// and `render` how the translated `text` replaces `value`.
function thinking(src, from, { value, raw = value, render = 'text', props }) {
  if (from.split(`text:${value}`).length !== 2) throw Error(`Expected one text value in ${from.slice(0, 80)}`);
  return once(src, from, `(0,Z.jsx)(ZhThinking,{${props},text:${raw},render:text=>${from.replace(`text:${value}`, `text:${render}`)}})`);
}
edit(/\/client\/assets\/ReadOnlyThreadTimeline-CiBrpDmJ\.js$/, src => {
  // Separate names from the timeline module's imports avoid its local shadowing.
  src = ['import { zhTranslateEffect, zhAtomsFactory, zhOptionToNullable, zhPending, zhThinkingRegistryContext, zhThinkingRuntime } from "./diffRendering-DymrpUg7.js";',
    'const zhEnvironmentAtoms = zhAtomsFactory(zhThinkingRuntime);', ''].join('\n') + src;
  const thinkingLabel = name => 'Y_(o({$_hash:`' + (name === 'Thinking' ? '946012c2d263ccd3' : 'e9425ec49c42b470') + '`,$_tree:`' + name + '`}))';
  // Activity row.
  src = thinking(src, `(0,Z.jsx)(Zs,{inline:!0,text:q_(n.entry.detail??l),cwd:r.markdownCwd,parseRawHtml:!1,extensions:n.active?${thinkingLabel('Thinking')}:${thinkingLabel('Thought')}})`,
    { value: 'q_(n.entry.detail??l)', raw: 'n.entry.detail??l', render: 'q_(text)', props: 'active:n.active,environmentId:r.activeThreadEnvironmentId,threadId:r.threadRef?.threadId' });
  // Collapsed work group: its latest thought as the summary label.
  src = thinking(src, `(0,Z.jsx)(Zs,{inline:!0,text:Fr(e),cwd:r.markdownCwd,parseRawHtml:!1,extensions:${thinkingLabel('Thought')}})`,
    { value: 'Fr(e)', raw: 'n.thought.detail??``', render: 'Fr(hi(q_(text)))', props: 'active:n.active,environmentId:r.activeThreadEnvironmentId,threadId:r.threadRef?.threadId' });
  // Tool row in progress or completed as a thought.
  src = thinking(src, `(0,Z.jsx)(Zs,{inline:!0,text:q_(n.detail??N),cwd:c.markdownCwd,parseRawHtml:!1,extensions:n.toolLifecycleStatus===\`inProgress\`?${thinkingLabel('Thinking').replace('o(', 'u(')}:${thinkingLabel('Thought').replace('o(', 'u(')}})`,
    { value: 'q_(n.detail??N)', raw: 'n.detail??N', render: 'q_(text)', props: 'active:n.toolLifecycleStatus===`inProgress`,environmentId:c.activeThreadEnvironmentId,threadId:c.threadRef?.threadId' });
  // Quoted thought from a source thread.
  src = thinking(src, '(0,Z.jsx)(Zs,{text:s.text,cwd:e.cwd,threadRef:{environmentId:e.environmentId,threadId:e.projectedItem.sourceThreadId},lineBreaks:!0})',
    { value: 's.text', props: 'environmentId:e.environmentId,threadId:e.projectedItem.sourceThreadId' });
  src = patchExpandedReasoningRenderer(src);
  // AI response body.
  src = thinking(src, '(0,Z.jsx)(Zs,{text:c,renderInsights:!0,previewMarkdownFences:!0,cwd:y,agentDirectories:b,threadRef:x,isStreaming:S,streamingId:C,lineBreaks:w,skills:r.skills,headingLevelOffset:3,onUseArtifactTemplate:r.onUseArtifactTemplate,onRunShellCommand:r.onRunShellCommand,onImageExpand:r.onImageExpand})',
    { value: 'c', props: 'kind:"response",active:S,environmentId:x?.environmentId,threadId:x?.threadId' });
  return src + '\n' + read('thinking-request.inc.js') + '\n' + bundleMarkdownParser() + '\n' + read('response-markdown.inc.js') + '\n' + read('thinking-client.inc.js');
});
writeArchive(input, output, replacements);
console.log('思考與回覆翻譯：已修改後端、環境授權傳輸與顯示接點，通過 V8 語法檢查。');
