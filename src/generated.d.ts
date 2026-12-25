/**
 * `scripts/data.mjs` writes these files, so a fresh copy of the repository doesn't have them.
 * With these types, Obsidian's plugin review can still check the code that uses them.
 */
declare module '*/generated/citation-terms.json' {
  const terms: Record<string, Record<string, string>>;
  const english: Record<string, string>;
  export { english as 'en-US' };
  export default terms;
}
declare module '*/generated/citations-compressed.json' {
  const base64: string;
  export default base64;
}
declare module '*/generated/numbering.json' {
  const systems: Record<string, { type: string; digits?: string; rules?: string }>;
  export default systems;
}
declare module '*/generated/emoji.json' {
  const names: Record<string, string>;
  export default names;
}
