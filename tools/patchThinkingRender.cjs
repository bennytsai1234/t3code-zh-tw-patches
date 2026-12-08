// Expanded work log: the entry component renders the full detail as Markdown; route only reasoning rows through ZhThinking.
const markdown = '(0,Z.jsx)(Zs,{className:`text-foreground`,text:f,cwd:i.markdownCwd,threadRef:i.threadRef??void 0,skills:i.skills,isStreaming:r,streamingId:n.id,headingLevelOffset:3,onUseArtifactTemplate:i.onUseArtifactTemplate,onImageExpand:i.onImageExpand,lineBreaks:!0})';
const from = 'g=f?' + markdown + ':';
const to = 'g=f?(n.itemType===`reasoning`?(0,Z.jsx)(ZhThinking,{text:f,active:r,environmentId:i.threadRef?.environmentId,threadId:i.threadRef?.threadId,render:text=>' +
  markdown.replace('text:f,', 'text,') + '}):' + markdown + '):';

function patchExpandedReasoningRenderer(source) {
  const matches = source.split(from).length - 1;
  if (matches !== 1) throw new Error(`Expected one expanded reasoning renderer, found ${matches}.`);
  return source.replace(from, () => to);
}

module.exports = { patchExpandedReasoningRenderer };
