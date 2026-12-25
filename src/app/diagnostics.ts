import { Modal, type App, type TFile } from 'obsidian';
import type { DocumentService } from '../document/service';
import type { NumberingRegistry } from '../core/registry';
import type { PreviousNotes } from './previous';

/** Explicit troubleshooting command; no background reporting UI. */
export class Diagnostics extends Modal {
  private generation = 0;
  constructor(
    app: App,
    private host: {
      registry: NumberingRegistry;
      documents: DocumentService;
      previous: PreviousNotes;
      available: boolean;
      readSource(file: TFile): Promise<string>;
    },
  ) {
    super(app);
  }
  onOpen() {
    const generation = ++this.generation;
    this.titleEl.setText('Markdown diagnostics');
    this.modalEl.addClass('extended-markdown-diagnostics');
    const pre = this.contentEl.createEl('pre');
    const file = this.app.workspace.getActiveFile();
    void (async () => {
      const p = this.host;
      const source = file && p.available ? await p.readSource(file) : undefined;
      const problem = source && (await p.previous.problem(source));
      const model = source === undefined ? undefined : p.documents.analyze(source);
      if (generation !== this.generation) return;
      const referenced = new Set(model?.footnotes.map((f) => f.id));
      pre.setText(
        JSON.stringify(
          {
            file: file?.path ?? null,
            fontCoverage:
              'Unverified for the current fonts. Font loading does not establish glyph coverage; Unicode output is preserved.',
            lists:
              model?.lists.map((l) => ({
                line: l.line + 1,
                system: l.context.system,
                reason: l.context.reason,
                start: l.items[0]?.ordinal,
                items: l.items.length,
              })) ?? [],
            footnotes:
              model?.footnotes.map((f) => ({
                id: f.id,
                ordinal: f.ordinal,
                system: f.context.system,
              })) ?? [],
            unreferencedDefinitions:
              model?.definitions.filter((d) => !referenced.has(d.id)).map((d) => d.id) ?? [],
            issues: [
              ...new Set([
                ...p.registry.diagnostics,
                ...(model?.diagnostics ?? []),
                ...(problem ? [problem] : []),
              ]),
            ],
          },
          null,
          2,
        ),
      );
    })().catch((error) => {
      if (generation === this.generation) pre.setText(String(error));
    });
  }
  onClose() {
    this.generation++;
    this.contentEl.empty();
  }
}
