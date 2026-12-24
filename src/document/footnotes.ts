/** The characters Obsidian accepts in a footnote name. */
export const footnoteIdPrefix = (source: string) => /^[^\s[\]\\`#<>]*/u.exec(source)![0];
export const validFootnoteId = (source: string) =>
  !!source && footnoteIdPrefix(source).length === source.length;
