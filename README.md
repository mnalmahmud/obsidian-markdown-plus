# Markdown Plus

Write reports, papers and manuals in [Obsidian](https://obsidian.md). Number figures, cite sources, merge table cells, and show a value anywhere in your text.

**[Install](https://mnalmahmud.github.io/obsidian-markdown-plus/getting-started/)** · **[Write your first report](https://mnalmahmud.github.io/obsidian-markdown-plus/first-report/)** · **[Cheat sheet](https://mnalmahmud.github.io/obsidian-markdown-plus/cheat-sheet/)** · **[All guides](https://mnalmahmud.github.io/obsidian-markdown-plus/)**

You write this:

```md
Requests are checked before they are stored [@smith2024], as [[#^fig-flow]] shows.

![[flow.svg|How a request is handled]] ^fig-flow

| Region | Year | Visits |
| ------ | ---- | -----: |
| North  | 2024 | 110    |
| ^      | 2025 | 120    |
| Total  | <    | 230    |

Table: Visits per year

^tbl-visits

We had ![[#^tbl-visits:Total.Visits]] visits in total.
```

Your note shows this:

![A note with a formatted citation, a link that reads Figure 1, a numbered figure, a table with merged cells, a sentence with the total from the table, and a bibliography.](docs/src/assets/examples/home-light.webp)

The bibliography file is named in the note's Properties.

## What you can do

| Feature                                                                                                                             | Example                                                |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| [Number figures, tables and code](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/figures/), and link to them by number   | `![[a.png\|Caption]] ^fig-name`, then `[[#^fig-name]]` |
| [Number headings](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/sections/) and add a table of contents                  | `numberSections: true`, `{{TOC}}`                      |
| [Number equations and theorems](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/equations/)                               | `$$E = mc^2$$ ^eq-energy`                              |
| [Cite sources](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/citations/) in APA, IEEE, Chicago or any other CSL style   | `[@smith2024, p. 12]`                                  |
| [Merge and color table cells](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/tables/), add totals, and put lists in them | `^` joins up, `<` joins left, `=sum`                   |
| [Reuse a Property or a table cell](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/reuse/) in any sentence                | `![[Prices#:adult]]`                                   |
| [Place notes in the margin](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/footnotes/)                                   | `[^note]{.margin}`                                     |
| [Use columns, grids and tabs](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/layout/)                                    | `::: {.columns}`                                       |
| [Make your own callouts](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/callouts/), also in lists                        | `- [!tip] Text`                                        |
| [Color and hide text](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/text/), and type emoji by name                      | `[text]{.red}`, `:tada:`                               |
| [Explain, fold and highlight code](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/code/)                                 | ` ```js {.numberLines} `                               |
| [Edit nested Properties](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/properties/)                                     | In Obsidian's own Properties panel                     |

There is more: [lists](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/lists/), [your own math commands](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/equations/#define-your-own-commands), [image sizes](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/images/), [long documents](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/long-documents/) and [numerals and readings of other languages](https://mnalmahmud.github.io/obsidian-markdown-plus/guide/languages/).

## Good to know

- **It works in every view.** Reading view, Live Preview and exported PDFs show the same numbers.
- **Your text stays as you wrote it.** The plugin changes how a note looks. It changes a file only when you run a command, choose a menu item, edit Properties, or rename something that other notes show.
- **It is private.** The plugin makes no network requests, collects nothing and needs no account. It looks through your notes to update values after a rename, and uses the clipboard only when you copy, cut or paste with footnotes or in nested Properties, or copy code that has notes.
- **It has limits.** Other apps and Obsidian Publish show some of this syntax as text. See [Limits and problems](https://mnalmahmud.github.io/obsidian-markdown-plus/reference/limits/).

## Install

You need Obsidian 1.9.10 or later. The plugin is tested on desktop, but not yet on phones and tablets.

1. In Obsidian, open **Settings → Community plugins** and choose **Browse**.
2. Search for **Markdown Plus**.
3. Choose **Install**, then **Enable**.

## Help and contribute

Found a problem or missing something? [Open an issue](https://github.com/mnalmahmud/obsidian-markdown-plus/issues). To work on the code, read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). The plugin includes [citeproc-js](https://github.com/Juris-M/citeproc-js) by Frank Bennett for citations, under the CPAL license, and other open source packages. See the [third-party notices](scripts/THIRD_PARTY_NOTICES).
