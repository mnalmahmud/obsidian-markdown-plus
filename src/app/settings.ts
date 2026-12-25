import { PluginSettingTab, Setting } from 'obsidian';
import type { App, SettingDefinitionControl } from 'obsidian';
import { calloutType } from '../features/callouts/types';
import type MarkdownPlus from './main';

const definitions = [
  {
    name: 'Smart punctuation',
    desc: 'Show curly quotes, long dashes, ellipses and arrows. Your file keeps what you typed.',
    control: { type: 'toggle', key: 'smartPunctuation' },
  },
  {
    name: 'Callout types',
    desc: 'Your own types, one per line, such as “recipe: orange, chef-hat”. The color is a name or a hex code. The icon is a name from lucide.dev.',
    control: {
      type: 'textarea',
      key: 'callouts',
      validate: (value: string) => {
        const wrong = value.split('\n').find((line) => line.trim() && !calloutType(line));
        if (wrong) return `This line is not a callout type: ${wrong}`;
      },
    },
  },
  {
    name: 'Math macros',
    desc: 'LaTeX commands for all notes, one per line, such as “\\newcommand{\\R}{\\mathbb{R}}”. A command that you remove works until you restart Obsidian.',
    control: { type: 'textarea', key: 'macros' },
  },
  {
    name: 'Bibliography files',
    desc: 'Paths in your vault, one per line. A note’s bibliography Property replaces this list.',
    control: { type: 'textarea', key: 'bibliography' },
  },
  {
    name: 'Citation style',
    desc: 'apa, ieee, chicago, or the path of a CSL file in your vault. A note’s csl Property replaces this.',
    control: { type: 'text', key: 'style' },
  },
] satisfies SettingDefinitionControl[];

export class ExtensionSettings extends PluginSettingTab {
  constructor(
    app: App,
    private readonly plugin: MarkdownPlus,
  ) {
    super(app, plugin);
  }
  getSettingDefinitions() {
    return definitions;
  }
  getControlValue(key: string): string | boolean {
    const { smartPunctuation, citations } = this.plugin.settings;
    if (key === 'smartPunctuation') return smartPunctuation;
    if (key === 'callouts' || key === 'macros') return this.plugin.settings[key];
    return key === 'style' ? citations.style : citations.bibliography.join('\n');
  }
  async setControlValue(key: string, value: string | boolean) {
    const { settings } = this.plugin;
    if (typeof value === 'boolean') settings.smartPunctuation = value;
    else if (key === 'callouts' || key === 'macros') settings[key] = value;
    else if (key === 'style') settings.citations.style = value.trim() || 'apa';
    else
      settings.citations.bibliography = value
        .split('\n')
        .map((path) => path.trim())
        .filter(Boolean);
    await this.plugin.applySettings();
  }
  /** Obsidian 1.13 and later build the settings from the definitions instead. */
  display() {
    this.containerEl.empty();
    for (const { name, desc, control } of definitions) {
      const setting = new Setting(this.containerEl).setName(name).setDesc(desc),
        value = this.getControlValue(control.key),
        change = (value: string | boolean) => this.setControlValue(control.key, value);
      if (control.type === 'toggle')
        setting.addToggle((input) => input.setValue(value === true).onChange(change));
      else if (control.type === 'textarea')
        setting.addTextArea((input) => input.setValue(String(value)).onChange(change));
      else setting.addText((input) => input.setValue(String(value)).onChange(change));
    }
  }
}
