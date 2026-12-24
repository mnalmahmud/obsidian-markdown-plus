declare module 'citeproc' {
  interface Citation {
    citationID: string;
    citationItems: import('../../document/citations').CitationItem[];
    properties: { noteIndex: number; mode?: 'composite' | 'author-only'; infix?: string };
  }
  class Engine {
    constructor(
      system: { retrieveItem(id: string): unknown; retrieveLocale(locale: string): string },
      style: string,
      locale?: string,
    );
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
  const CSL: { Engine: typeof Engine };
  export default CSL;
}
