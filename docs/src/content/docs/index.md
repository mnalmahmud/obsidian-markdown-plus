---
title: Extended Markdown
description: Syntax and examples for the Extended Markdown plugin for Obsidian.
---

Extended Markdown adds Markdown features that Obsidian does not have, and extends the ones it does. It requires Obsidian 1.9.10 or later. Desktop checks cover Reading View, Live Preview and native PDF export. Rendering preserves the note's source text.

## Install

Copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/extended-markdown/`. Enable **Extended Markdown** under **Settings → Community plugins**.

## Features

- [Attributes](./features/attributes/) for headings, blocks, spans, links, images and code.
- [Containers](./features/containers/) for fenced Divs, columns and tabs.
- [Lists and line blocks](./features/lists/) for alphabetic and Roman lists, definitions, examples and verse.
- [Tables](./features/tables/) for merged cells, table values in the text, multiline and grid tables, captions and footers.
- [Typography and revisions](./features/typography/) for scripts, escaped spaces and CriticMarkup.
- [Document references and contents](./features/references/) for figures, equations, listings, theorems, links to them from any note, embeds inside a sentence, embedded ranges of blocks, section numbers, TOCs and caption lists.
- [Citations](./features/citations/) for local bibliographies and CSL styles.
- [Numbering and footnotes](./features/numbering/) for language scopes, Unicode numerals, inline notes, margin notes and footer placement.
- [Images and code](./features/images-and-code/) for responsive dimensions, figures and code lines.
- [Properties and completion](./features/properties/) for nested YAML, property values in the text and editor suggestions.
