# Extended Markdown

Extended Markdown adds attributes, containers, structured lists and tables, and citations to Obsidian. It also localizes list and footnote numbers, adds responsive image sizes and improves nested Properties editing. The plugin extends Obsidian's parser and preserves note source during rendering.

Requires **Obsidian 1.9.10 or later**. Reading View, Live Preview and native PDF export are tested on desktop. See [platform coverage](docs/TESTING.md#native-obsidian).

## Build and install

Use Node 24+, pnpm 12+ and Python 3.

```sh
pnpm install --frozen-lockfile
pnpm build
```

Copy `main.js`, `manifest.json` and `styles.css` to `<vault>/.obsidian/plugins/extended-markdown/`, then enable **Extended Markdown** under **Settings → Community plugins**. The first build downloads pinned standards data. Citations use local resources and the bundled styles work offline.

## Examples

Use a language scope to localize a list. This renders the three items with Bengali markers ৫, ৬ and ৭.

```md
::: {lang=bn}

5. First
9. Second
2. Third

:::
```

Add classes and other attributes to text. Use your theme or CSS snippets to style the classes.

```md
This is [important]{.highlight title="Important"}.
```

Use `{{TOC}}` for a table of contents or `![[image.png|50%]]` for a responsive image. Write `![[image.png|Caption]] ^fig-diagram` for a numbered figure, and link to it with `[[#^fig-diagram]]`, which shows “Figure 1”. Type `@` for citation and document-reference suggestions. In Live Preview, use the native **Add property** button and select **Nested** from the property type menu to create an object or list.

## Documentation

- [Feature guide source](docs/src/content/docs/features/)
- [Architecture and native hooks](docs/ARCHITECTURE.md)
- [Tests, profiling and releases](docs/TESTING.md)
- [Project license](LICENSE) and [third-party notices](scripts/THIRD_PARTY_NOTICES)
