import type { NativeNode } from '../../core/syntax';
import type { SourcePoint } from '../../core/positions';
type Eat = { (source: string): (node: NativeNode) => NativeNode; now(): SourcePoint };
const literal = new Set(['code', 'inlineCode', 'math', 'inlineMath', 'html', 'comment', 'yaml']);
/** Substitutions are text, never templates, URLs, HTML or recursively parsed Markdown. */
export function substitutionToken(eat: Eat, source: string, silent?: boolean) {
  const match = /^\[%([^\]\r\n]+)\]/.exec(source);
  if (!match) return;
  if (silent) return true;
  return eat(match[0])({
    type: 'paragraph',
    data: { hName: 'span' },
    children: [{ type: 'text', value: match[0] }],
    referenceSource: match[0],
    substitution: { key: match[1] },
  });
}
substitutionToken.locator = (source: string, from: number) => source.indexOf('[%', from);

export function substituteProperties(root: NativeNode, properties: Record<string, unknown>) {
  const normalize = (key: string) => key.replace(/ /g, '').toLowerCase();
  const keys = new Map<string, string[]>();
  for (const key of Object.keys(properties))
    keys.set(normalize(key), [...(keys.get(normalize(key)) ?? []), key]);
  const visit = (node: NativeNode) => {
    if (literal.has(node.type)) return;
    if (node.substitution) {
      const requested = node.substitution.key,
        candidates = keys.get(normalize(requested)) ?? [],
        key = Object.hasOwn(properties, requested)
          ? requested
          : candidates.length === 1
            ? candidates[0]
            : undefined,
        value = key === undefined ? undefined : properties[key];
      if (
        key === undefined ||
        (value !== null && !['string', 'number', 'boolean'].includes(typeof value))
      ) {
        (root.diagnostics ??= []).push(
          `Unresolved or nonscalar property substitution: ${requested}`,
        );
        return;
      }
      const result = value === null ? '' : String(value);
      node.substitution.text = result;
      node.data!.hProperties = { 'data-extended-markdown-property': result };
      node.presentation = { feature: 'substitutions', text: result, attributes: {}, hidden: [] };
    }
    node.children?.forEach(visit);
  };
  visit(root);
}
