import type { NativeNode } from '../../core/syntax';
import { parseAttributes, safeAttributes } from '../../document/attributes';
import type { SyntaxFeature } from '../../document/feature';
import { prepareLayouts } from './layout';
type Eat = (source: string) => (node: NativeNode) => NativeNode;

function divFence(eat: Eat, source: string, silent?: boolean) {
  const match = /^ {0,3}(:{3,})([^\n]*)(?:\n|$)/.exec(source);
  if (!match) return;
  const tail = match[2].trim(),
    braced = /^(\{.*\})[ \t]*:*$/.exec(tail),
    attrs = tail
      ? (parseAttributes(braced?.[1] ?? tail.replace(/\s+:+\s*$/, '').trimEnd()) ??
        (/^[^{}\s]+$/.test(tail) ? { class: tail } : undefined))
      : undefined;
  if (tail && !attrs) return;
  if (silent) return true;
  return eat(match[0].replace(/\n$/, ''))({
    type: 'extendedMarkdownDivFence',
    value: match[0].replace(/\n$/, ''),
    div: attrs,
    attributeSources: tail.startsWith('{') ? [braced?.[1] ?? tail] : undefined,
  });
}

/** Group native blocks; code, math, comments and HTML remain native literal nodes. */
function groupDivs(root: NativeNode): void {
  if (!root.children) return;
  const output: NativeNode[] = [],
    stack: NativeNode[] = [];
  const append = (node: NativeNode) => (stack.at(-1)?.children ?? output).push(node);
  for (const node of root.children) {
    if (node.type !== 'extendedMarkdownDivFence') {
      groupDivs(node);
      append(node);
      continue;
    }
    if (node.div) {
      const props = safeAttributes(node.div, true) ?? {};
      const inherited = { ...node.div };
      if (node.div.class) inherited.className = node.div.class;
      const div: NativeNode = {
        type: 'paragraph',
        div: inherited,
        attributeSources: node.attributeSources,
        fences: node.position ? [node.position] : [],
        position: node.position && { start: node.position.start, end: root.position!.end },
        data: { hName: 'div', hProperties: props },
        children: [],
      };
      append(div);
      stack.push(div);
    } else if (stack.length) {
      const div = stack.pop()!;
      if (node.position) {
        div.fences!.push(node.position);
        div.position!.end = node.position.end;
      }
    } else {
      append({ ...node, type: 'paragraph', children: [{ type: 'text', value: node.value }] });
    }
  }
  root.children = output;
}

export const containers: SyntaxFeature = {
  name: 'containers',
  blocks: { extendedMarkdownDivFence: { tokenize: divFence, interruptsParagraph: true } },
  group: groupDivs,
  arrange: prepareLayouts,
};
