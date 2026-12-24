import type { NativeNode } from '../../core/syntax';
import type { CitationSyntax } from '../../document/citations';
import type { SourcePoint } from '../../core/positions';
interface InlineParser {
  inlineMethods: string[];
  inlineTokenizers: Record<string, unknown>;
  tokenizeInline(source: string, start: SourcePoint): NativeNode[];
}
const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** CSL rich text has a smaller vocabulary than Markdown; native parsing stays authoritative. */
function rich(nodes: NativeNode[]): string | undefined {
  let html = '';
  for (const node of nodes) {
    if (node.type === 'text') {
      html += escape(node.value ?? '');
      continue;
    }
    const tag =
      node.type === 'emphasis'
        ? 'i'
        : node.type === 'strong'
          ? 'b'
          : ['sup', 'sub'].includes(node.data?.hName ?? '')
            ? node.data!.hName
            : undefined;
    if (!tag) return;
    const child = rich(node.children ?? []);
    if (child === undefined) return;
    html += `<${tag}>${child}</${tag}>`;
  }
  return html;
}
/** Keep the actual native tokenizer registration while preparing locale-aware affixes. */
export function citationAffixes(parser: InlineParser, raw: string, start: SourcePoint) {
  const methods = parser.inlineMethods.filter((method) => method !== 'extendedCitation'),
    tokenizers = parser.inlineTokenizers;
  return (syntax: CitationSyntax): NativeNode[] | undefined => {
    const methodDescriptor = Object.getOwnPropertyDescriptor(parser, 'inlineMethods'),
      tokenDescriptor = Object.getOwnPropertyDescriptor(parser, 'inlineTokenizers');
    try {
      parser.inlineMethods = methods;
      parser.inlineTokenizers = tokenizers;
      let unsupported = false;
      for (const item of syntax.items)
        for (const kind of ['prefix', 'suffix'] as const) {
          if (!item[kind]) continue;
          const html = rich(parser.tokenizeInline(item[kind]!, start));
          if (html === undefined) unsupported = true;
          else if (kind === 'prefix') item.prefixMarkup = html;
          else item.suffixMarkup = html;
        }
      return unsupported ? parser.tokenizeInline(raw, start) : undefined;
    } finally {
      if (methodDescriptor) Object.defineProperty(parser, 'inlineMethods', methodDescriptor);
      else Reflect.deleteProperty(parser, 'inlineMethods');
      if (tokenDescriptor) Object.defineProperty(parser, 'inlineTokenizers', tokenDescriptor);
      else Reflect.deleteProperty(parser, 'inlineTokenizers');
    }
  };
}
