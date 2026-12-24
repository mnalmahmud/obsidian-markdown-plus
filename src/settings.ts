import { PluginSettingTab, Setting } from 'obsidian';
import type { App } from 'obsidian';
import type ExtendedMarkdown from './main';
export class ExtensionSettings extends PluginSettingTab {
  constructor(
    app: App,
    private readonly plugin: ExtendedMarkdown,
  ) {
    super(app, plugin);
  }
  display() {
    this.containerEl.empty();
    new Setting(this.containerEl)
      .setName('Smart punctuation')
      .setDesc(
        'Display typographic quotes, dashes and ellipses without changing source punctuation.',
      )
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.features.smartPunctuation).onChange(async (value) => {
          this.plugin.settings.features.smartPunctuation = value;
          await this.plugin.applySettings();
        }),
      );
    new Setting(this.containerEl)
      .setName('Bibliography files')
      .setDesc('Vault paths, one per line. A note’s bibliography Property overrides this list.')
      .addTextArea((input) =>
        input
          .setValue(this.plugin.settings.citations.bibliography.join('\n'))
          .onChange(async (value) => {
            this.plugin.settings.citations.bibliography = value
              .split('\n')
              .map((p) => p.trim())
              .filter(Boolean);
            await this.plugin.applySettings();
          }),
      );
    new Setting(this.containerEl)
      .setName('Citation style')
      .setDesc(
        'apa, ieee, chicago, or the vault path of a local CSL file. A note’s csl Property overrides this.',
      )
      .addText((input) =>
        input.setValue(this.plugin.settings.citations.style).onChange(async (value) => {
          this.plugin.settings.citations.style = value.trim() || 'apa';
          await this.plugin.applySettings();
        }),
      );
  }
}
