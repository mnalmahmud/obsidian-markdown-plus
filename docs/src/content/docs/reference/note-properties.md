---
title: Note Properties
description: Every Property that Markdown Plus uses.
---

Add any of these to a note's Properties. They change only that note.

## Numbers and contents

| Property         | Value        | What it does                                                                          |
| ---------------- | ------------ | ------------------------------------------------------------------------------------- |
| `numberSections` | `true`       | Numbers the headings                                                                  |
| `sectionsDepth`  | `-1` to `6`  | How many heading levels get a number. `-1` means all, and `0` follows `chaptersDepth` |
| `chapters`       | `true`       | Numbers figures, tables, equations and code by chapter                                |
| `chaptersDepth`  | `1` to `6`   | The heading level that starts a chapter. Normally `1`                                 |
| `autoEqnLabels`  | `true`       | Numbers every equation between `$$`                                                   |
| `continues`      | `"[[Note]]"` | Continues the numbers of another note                                                 |
| `toc_levels`     | `"1,3..4"`   | The heading levels in `{{TOC}}`                                                       |

## Citations and footnotes

| Property       | Value                              | What it does                                                 |
| -------------- | ---------------------------------- | ------------------------------------------------------------ |
| `bibliography` | A path, or a list of paths         | The bibliography files, starting from the vault's top folder |
| `csl`          | `apa`, `ieee`, `chicago` or a path | The citation style                                           |
| `nocite`       | `'@key'` or `'@*'`                 | Also lists sources that you didn't cite                      |
| `footnotes`    | `margin`                           | Puts footnotes in the margin                                 |

## Language

| Property | Value                         | What it does                       |
| -------- | ----------------------------- | ---------------------------------- |
| `lang`   | A language code, such as `bn` | Sets the language and its numerals |
| `dir`    | `ltr`, `rtl` or `auto`        | Sets the text direction            |

## Labels

Change the word before a number, such as “Figure”.

| Property                                                                                               | For                  |
| ------------------------------------------------------------------------------------------------------ | -------------------- |
| `figPrefix`                                                                                            | Figures              |
| `tblPrefix`                                                                                            | Tables               |
| `lstPrefix`                                                                                            | Code blocks          |
| `eqnPrefix`                                                                                            | Equations            |
| `secPrefix`                                                                                            | Sections             |
| `thmPrefix`, `lemPrefix`, `corPrefix`, `prpPrefix`, `cnjPrefix`, `defPrefix`, `exmPrefix`, `exrPrefix` | Theorems and similar |

To give one word for a single figure and one for several, write both: `figPrefix: [Abbildung, Abbildungen]`.

| Property   | Changes the title of |
| ---------- | -------------------- |
| `lofTitle` | `\listoffigures`     |
| `lotTitle` | `\listoftables`      |
| `lolTitle` | `\listoflistings`    |

Leave the value empty to show no title.
