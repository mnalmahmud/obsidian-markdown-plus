---
title: Cheat sheet
description: All Markdown Plus syntax on one page.
---

Find what you want in the right column, and copy the left one. Each part links to the pages that explain it.

## Numbers and references

| Write                                 | Get                          |
| ------------------------------------- | ---------------------------- |
| `![[a.png\|Caption]] ^fig-name`       | A numbered figure            |
| `Table: Caption`, then `^tbl-name`    | A numbered table             |
| `Listing: Caption`, then `^lst-name`  | A numbered code block        |
| `$$…$$`, then `^eq-name`              | A numbered equation          |
| `> [!theorem] Name`, then `^thm-name` | A numbered theorem           |
| `[[#^fig-name]]`                      | A link that shows “Figure 1” |
| `[@fig:a; @fig:b]`                    | A link to several figures    |
| `# Heading {-}`                       | A heading without a number   |
| `{{TOC}}`, `{{TOC:2-3}}`              | A table of contents          |
| `\listoffigures`                      | A list of all figures        |

In Live Preview, you can right-click an image, table, equation or code block to add the caption or the name.

More: [Figures and tables](../guide/figures/) · [Headings](../guide/sections/) · [Equations and theorems](../guide/equations/) · [Long documents](../guide/long-documents/)

## Citations and footnotes

| Write                      | Get                           |
| -------------------------- | ----------------------------- |
| `[@key, p. 12]`            | A citation in parentheses     |
| `@key`                     | A citation in the sentence    |
| `[-@key]`                  | A citation without the author |
| `::: {#refs}` … `:::`      | The place of the bibliography |
| `^[Text]`                  | An inline footnote            |
| `[^name]{.margin}`         | A footnote in the margin      |
| `::: {#footnotes}` … `:::` | The place of the footnotes    |

More: [Citations](../guide/citations/) · [Footnotes](../guide/footnotes/)

## Tables and lists

| Write                     | Get                                                |
| ------------------------- | -------------------------------------------------- |
| `^` in a cell             | A cell joined with the one above                   |
| `<` in a cell             | A cell joined with the one on its left             |
| `=sum`, `=average`        | A total of the numbers above                       |
| `Text {.red}` in a cell   | A colored cell                                     |
| `{width=30%}` in a header | A column with this width                           |
| `- [!tip] Text`           | A callout in a list                                |
| `a.`, `(1)`, `iv.`        | A list with letters, parentheses or Roman numerals |
| `Term`, then `: Meaning`  | A definition                                       |
| `(@name) Text`            | A numbered example                                 |
| `\| Line`                 | A line that keeps its break and indentation        |

More: [Tables](../guide/tables/) · [Callouts](../guide/callouts/) · [Lists](../guide/lists/)

## Text

| Write                    | Get                                       |
| ------------------------ | ----------------------------------------- |
| `H~2~O`, `m^2^`          | Subscript, superscript                    |
| `[text]{.underline}`     | Underlined text                           |
| `[text]{.smallcaps}`     | Small capitals                            |
| `[text]{.red}`           | Colored text                              |
| `[text]{.spoiler}`       | Text that is hidden until you point at it |
| `:tada:`                 | An emoji                                  |
| `{漢字\|かんじ}`         | A word with its reading above it          |
| `25\ m`                  | A space that never breaks the line        |
| `{++new++}`, `{--old--}` | A suggested change                        |
| `{~~old~>new~~}`         | A suggested replacement                   |
| `{>>note<<}`             | A comment                                 |

More: [Text formatting](../guide/text/) · [Languages](../guide/languages/)

## Values and text from other places

| Write                            | Get                                   |
| -------------------------------- | ------------------------------------- |
| `![[Note#:price]]`               | The value of a Property               |
| `![[Note#^tbl-name:Row.Column]]` | The value of a table cell             |
| `![[Note#^id]]` in a sentence    | A paragraph as part of the sentence   |
| `![[Note#^first..^last]]`        | All blocks from the first to the last |

More: [Reuse values and text](../guide/reuse/)

## Images, code and layout

| Write                       | Get                             |
| --------------------------- | ------------------------------- |
| `![[a.png\|50%]]`           | An image at half the text width |
| ` ```js {.numberLines} `    | Code with line numbers          |
| ` ```js {filename="a.js"} ` | Code with a file name           |
| ` ```js {.fold} `           | Code that you can fold          |
| `` `x = 1`{.js} ``          | Colored code in a sentence      |
| `code # <1>`                | A note on a line of code        |
| `::: {.columns}`            | Columns                         |
| `::: {layout-ncol=2}`       | A grid with two columns         |
| `::: {.panel-tabset}`       | Tabs                            |

More: [Images](../guide/images/) · [Code](../guide/code/) · [Columns, grids and tabs](../guide/layout/)

## Suggestions while you type

| Type                 | You can choose from                    |
| -------------------- | -------------------------------------- |
| `@`                  | Sources and numbered figures           |
| `(@`                 | Named examples                         |
| `[[#^`               | Block IDs, from Obsidian               |
| `![[Note#:`          | The note's Properties and their values |
| `![[Note#^tbl-name:` | The table's rows and columns           |
| `:sm`                | Emoji                                  |
| `{.`                 | Styles and options                     |
