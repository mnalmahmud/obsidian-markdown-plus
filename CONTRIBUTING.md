# Contributing

## What belongs in the plugin

A feature must add Markdown syntax, extend Obsidian's own, or help you write it. It must also:

1. solve a real problem in a note,
2. do something that Obsidian does not already do well,
3. extend Obsidian's own syntax where that can carry it, such as block IDs, aliases and callouts,
4. be the only way to write it, unless a second form can do more,
5. never break Obsidian's own links, headings, Properties or editing.

Other Markdown apps are a source of ideas. Compatibility with them is not a goal.

That another plugin already does something is no reason to leave it out. The goal is one plugin for everything in a Markdown file.

These do not belong here: sidebars and panels, syntax that only other apps read, reference manager features, word counts, tasks, slides, and anything that manages the vault instead of a note.

These were removed on purpose, so please don't add them again: `{:.class}`, `{:toc}`, `[Heading]` as a link, `[text]{.mark}`, simple tables, raw HTML and LaTeX blocks, title blocks, reusable attribute definitions, glossaries, abbreviations and `[%property]`. Obsidian or another form in the plugin already covers most of them, and the rest were rarely needed.

## Build

Use Node 24+ and pnpm 12+. The first build downloads pinned standards data.

```sh
pnpm install --frozen-lockfile
pnpm build
```

## How the code is organized

| Folder          | What it holds                                                                                |
| --------------- | -------------------------------------------------------------------------------------------- |
| `src/core/`     | Access to Obsidian's parser. It knows nothing about single features                          |
| `src/document/` | Numbers, references and source positions of a note, shared by all views                      |
| `src/view/`     | Display helpers that several features need                                                   |
| `src/features/` | One folder per feature: `syntax.ts` parses it, `view.ts` displays it and adds commands       |
| `src/app/`      | The plugin itself: settings, the worker, and running the features in each view and in export |

Each folder imports only from the ones above it, and features never import each other. A test checks this.

To add a feature, create its folder and list it in `src/features/index.ts` for syntax and in `src/features/views.ts` for display. The lists are separate because the worker cannot load Obsidian's interface code. Features run in list order.

Rendering never changes a note. Only commands, Properties edits and renames write to a file.

### Private parts of Obsidian

The plugin uses a few things that Obsidian does not document. Each one is checked before use, restored when the plugin is turned off, and has a fallback.

| What                                                        | Why                                                                                   | If it is missing                             |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------- |
| The Markdown parser                                         | Adds syntax before Obsidian renders. An adapter covers each of the two known versions | Notes look as they do without the plugin     |
| `Worker.prototype.postMessage`                              | Sends preview requests to the plugin's worker, which knows the added syntax           | The parser on the main thread does the work  |
| `metadataTypeManager.getTypeInfo`                           | Shows the editor for nested Properties                                                | Obsidian's own field                         |
| `Workspace.openLinkText`, `MarkdownView.setEphemeralState`  | Open links to ranges, table cells, callout blocks and tabs at the right place         | Obsidian opens the note                      |
| `suggestManager.getBlockSuggestions`, `editorSuggest` order | Suggest blocks in callouts, Property values and table values                          | Only these suggestions are missing           |
| The Outline's `getHeadings`                                 | Shows section numbers and hides attributes                                            | The Outline shows headings as they are typed |

## Test

The tests need Obsidian. On Linux, download the two tested versions once, about 120 MB each:

```sh
node tests/obsidian.mjs minimum
node tests/obsidian.mjs latest
```

On other systems, set `OBSIDIAN_ASAR` to the `resources/obsidian.asar` of your installation.

| Command                        | What it does                                                                           |
| ------------------------------ | -------------------------------------------------------------------------------------- |
| `pnpm check`                   | Checks formatting, types and Obsidian's plugin rules, builds, and runs the fast tests  |
| `pnpm test:host --pdf --fonts` | Tests both versions of Obsidian itself, with PDF export (needs Poppler)                |
| `node tests/compare.mjs HEAD`  | Lists the notes that render differently than in a commit                               |
| `pnpm test:conformance`        | Compares shared syntax with Pandoc. Set `PANDOC` to the version in `tests/pandoc.json` |
| `pnpm profile`                 | Measures parsing and citation speed                                                    |

Useful options for `test:host`: `--window` shows Obsidian, `--repeat=3` finds tests that sometimes fail, and the variable `MARKDOWN_PLUS_TEST_ONLY` runs only the tests whose name matches it. Reports go to `build/`.

Keep the line endings and the byte order mark in `tests/vault/boundaries.md`. A test depends on them.

## Documentation

The site is in `docs/`. Preview it with:

```sh
pnpm --dir docs install --frozen-lockfile
pnpm --dir docs dev
```

Every picture shows the code block above it in the real Obsidian. After you change an example, take its picture again:

```sh
node docs/screenshots.mjs --only=figure,tabs
```

Files that examples use are in `docs/examples/`. GitHub publishes the site from the default branch when **Settings → Pages → Source** is set to **GitHub Actions**.

## Release

`pnpm release` puts the three plugin files in `build/releases/<version>/`. The GitHub release tag must match the version in `manifest.json`, such as `0.1.0`. The release workflow tests, attests and publishes the files.

The plugin is MIT licensed. The bundled citation engine, citeproc-js, uses CPAL, which asks distributed builds to name it. See `scripts/THIRD_PARTY_NOTICES`.
