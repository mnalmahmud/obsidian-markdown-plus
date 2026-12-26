import type { NativeNode } from '../../core/syntax';
import { parseAttributeList } from '../../document/attributes';
import { hasClass } from '../../core/labels';

const isNote = (node: NativeNode) =>
  !node.citation && (node.type === 'footnote' || node.type === 'footnoteReference');

/** Take `{.margin}` after a footnote, before attributes of unknown owners become text. */
export function markMarginNotes(node: NativeNode): void {
  node.children?.forEach((child, index, children) => {
    const previous = children[index - 1];
    if (
      previous &&
      isNote(previous) &&
      child.type === 'extendedAttributes' &&
      hasClass(parseAttributeList(child.value!)?.attributes.class, 'margin')
    ) {
      previous.margin = true;
      child.type = 'paragraph';
      child.data = { hName: 'span' };
      child.presentation = {
        feature: 'footnotes',
        attributes: {},
        hidden: child.position ? [child.position] : [],
      };
      delete child.value;
    } else markMarginNotes(child);
  });
}

const flow = new Set(['root', 'paragraph', 'list', 'listItem', 'strong', 'emphasis', 'delete']);
const simple = (node: NativeNode): boolean =>
  !['footnote', 'footnoteReference'].includes(node.type) && (node.children ?? []).every(simple);

/** The text of a note, if it can stand inside a paragraph. */
function marginContent(note: NativeNode): NativeNode[] | undefined {
  const paragraphs =
    note.type === 'footnote' ? [{ type: 'paragraph', children: note.children }] : note.children;
  // HTML has no lists, tables or code blocks inside a paragraph.
  if (!paragraphs?.length || !paragraphs.every((p) => p.type === 'paragraph' && !p.data?.hName))
    return;
  if (!paragraphs.every(simple)) return;
  const copy = JSON.parse(JSON.stringify(paragraphs)) as NativeNode[];
  for (const paragraph of copy) {
    paragraph.data = {
      hName: 'span',
      hProperties: { className: 'markdown-plus-margin-paragraph' },
    };
    paragraph.children = paragraph.children?.filter((child) => child.type !== 'blockid');
  }
  return copy;
}

/** Put a copy of each margin note beside its first reference, for Reading View and PDFs. */
export function placeMarginNotes(root: NativeNode, everyNote: boolean): void {
  const definitions = new Map<string, NativeNode>(),
    all = new Set<NativeNode | string>(),
    placed = new Map<NativeNode | string, NativeNode>();
  const keyOf = (node: NativeNode) => node.identifier?.toLowerCase() ?? node;
  const collect = (node: NativeNode) => {
    if (node.type === 'footnoteDefinition' && !definitions.has(keyOf(node) as string))
      definitions.set(keyOf(node) as string, node);
    if (['footnote', 'footnoteReference'].includes(node.type)) all.add(keyOf(node));
    node.children?.forEach(collect);
  };
  collect(root);
  const visit = (node: NativeNode) => {
    if (!node.children) return;
    node.children = node.children.flatMap((child) => {
      if (!isNote(child)) {
        if (flow.has(child.type) && [undefined, 'span'].includes(child.data?.hName)) visit(child);
        return [child];
      }
      const wanted = everyNote || child.margin,
        key = keyOf(child),
        note = child.type === 'footnote' ? child : definitions.get(key as string),
        content = wanted && note && !placed.has(key) ? marginContent(note) : undefined;
      delete child.margin;
      if (!content) return [child];
      child.margin = true;
      placed.set(key, note!);
      return [
        child,
        {
          type: 'paragraph',
          data: {
            hName: 'span',
            hProperties: { className: 'markdown-plus-margin-note', role: 'note' },
          },
          children: content,
        },
      ];
    });
  };
  visit(root);
  // CSS hides these notes in the list at the end while they show in the margin.
  for (const note of placed.values())
    (note.type === 'footnote' ? note : note.children!.at(-1)!).children!.push({
      type: 'paragraph',
      data: {
        hName: 'span',
        hProperties: {
          className:
            'markdown-plus-margin-source' +
            (placed.size === all.size ? ' markdown-plus-margin-only' : ''),
        },
      },
      children: [],
    });
}
