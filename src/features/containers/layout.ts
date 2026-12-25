import type { NativeNode } from '../../core/syntax';
import { plainLabel } from '../../core/labels';

/** Panels retain the original native headings and their source positions. */
export function prepareLayouts(root: NativeNode): void {
  const visit = (node: NativeNode) => {
    node.children?.forEach(visit);
    if (
      !node.div ||
      !node.presentation?.attributes.className?.split(/\s+/).includes('panel-tabset')
    )
      return;
    const children = node.children ?? [],
      level = children.find((n) => n.type === 'heading')?.depth;
    if (!level) return;
    const output: NativeNode[] = [];
    let panel: NativeNode | undefined;
    for (const child of children) {
      if (child.type === 'heading' && child.depth === level) {
        panel = {
          type: 'paragraph',
          data: {
            hName: 'section',
            hProperties: {
              className: 'markdown-plus-tab-panel',
              'data-markdown-plus-tab-title': plainLabel(child),
              'data-markdown-plus-tab-from': child.position!.start.line - 1,
              'data-markdown-plus-tab-to': node.position!.end.line - 1,
            },
          },
          children: [],
        };
        const previous = output.at(-1);
        if (previous?.data?.hProperties?.['data-markdown-plus-tab-to'] !== undefined)
          previous.data.hProperties['data-markdown-plus-tab-to'] = child.position!.start.line - 1;
        output.push(panel);
      }
      (panel?.children ?? output).push(child);
    }
    node.children = output;
  };
  visit(root);
}
