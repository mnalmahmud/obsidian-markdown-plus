import { parse } from 'yaml';

/** Share unchanged YAML within each runtime. The desktop adapter supplies Obsidian's parser. */
export function createFrontmatterReader(
  parser: (yaml: string) => unknown = (yaml) => parse(yaml, { maxAliasCount: 100 }),
) {
  const cache = new Map<string, Record<string, unknown> | null>();
  const empty: Record<string, unknown> = {};
  return (yaml: string): Record<string, unknown> | null => {
    if (!yaml.trim()) return empty;
    if (cache.has(yaml)) return cache.get(yaml)!;
    let properties: Record<string, unknown> | null = null;
    try {
      const value = parser(yaml);
      if (value && typeof value === 'object' && !Array.isArray(value))
        properties = value as Record<string, unknown>;
    } catch {
      // Consumers decide how to report malformed frontmatter.
    }
    if (yaml.length <= 64 * 1024) {
      if (cache.size >= 8) cache.delete(cache.keys().next().value!);
      cache.set(yaml, properties);
    }
    return properties;
  };
}
