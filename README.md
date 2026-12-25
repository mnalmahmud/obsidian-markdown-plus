# Markdown Plus

The Markdown features Obsidian is missing, written the way Obsidian writes things.

```md
Requests are checked before they are stored [@smith2024], as [[#^fig-flow]] shows.

![[flow.svg|How a request is handled]] ^fig-flow
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/src/assets/examples/home-dark.webp">
  <img src="docs/src/assets/examples/home-light.webp" width="640" alt="A note with a formatted citation, a link that reads Figure 1, a numbered figure, a table with merged cells and a sentence with a total from the table.">
</picture>

- **Number** figures, tables, equations, code, theorems and headings, and link to them by number.
- **Cite** sources from a BibTeX or CSL JSON file in any citation style.
- **Build** tables with merged cells, columns, tabs, margin notes and richer lists.
- **Reuse** a Property or a table cell inside any sentence.
- **Edit** nested Properties in Obsidian's own panel.

It works in Reading View, Live Preview and PDF export. Your files keep the text you wrote, and everything runs on your device.

## Install

You need Obsidian 1.9.10 or later. Get `main.js`, `manifest.json` and `styles.css` from a release, or [build them](CONTRIBUTING.md#build). Put them in `.obsidian/plugins/markdown-plus/` in your vault, restart Obsidian, and turn on **Markdown Plus** under **Settings → Community plugins**.

It has been tested on desktop, but not on phones and tablets.

## Learn more

- [Get started](docs/src/content/docs/getting-started.mdx)
- [Cheat sheet](docs/src/content/docs/cheat-sheet.md): all syntax on one page
- [Limits and problems](docs/src/content/docs/reference/limits.md)
- [Contributing](CONTRIBUTING.md)

[MIT license](LICENSE) · [Third-party notices](scripts/THIRD_PARTY_NOTICES)
