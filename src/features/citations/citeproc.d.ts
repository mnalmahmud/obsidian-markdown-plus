declare module 'citeproc' {
  interface Citation {
    citationID: string;
    citationItems: import('../../document/citations').CitationItem[];
    properties: { noteIndex: number; mode?: 'composite' | 'author-only'; infix?: string };
  }
  interface Engine {
    opt: { xclass: 'note' | 'in-text' };
    updateItems(ids: string[]): void;
    updateUncitedItems(ids: string[]): void;
    processCitationCluster(
      citation: Citation,
      before: [string, number][],
      after: [string, number][],
    ): [unknown, [number, string, string][]];
    makeBibliography(): false | [Record<string, unknown>, string[]];
    setOutputFormat(format: 'html' | 'text'): void;
  }
  const CSL: {
    Engine: new (
      system: { retrieveItem(id: string): unknown; retrieveLocale(locale: string): string },
      style: string,
      locale?: string,
    ) => Engine;
  };
  export default CSL;
}
