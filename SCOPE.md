# Scope

**Promise:** The Markdown features Obsidian is missing, written the way Obsidian writes things.

**For:** anyone who writes structured notes and documents in Obsidian, including papers and reports.

## The rule

A feature must **add Markdown syntax, extend Obsidian's own, or help you write it**. It must also pass these checks:

1. It solves a real problem in a note.
2. Obsidian does not already do it well.
3. It extends Obsidian's own syntax where that can carry it, such as block IDs, aliases and callouts. If not, use the form most Markdown apps share. New syntax is fine when neither exists.
4. There is only one way to write it, unless the second form does something the first cannot.
5. It never breaks Obsidian's own links, headings, Properties or editing.

Compatibility with other Markdown apps is not a goal. Other specs are a source of ideas: [Pandoc](https://pandoc.org/MANUAL.html#pandocs-markdown), [pandoc-crossref](https://lierdakil.github.io/pandoc-crossref/), [MultiMarkdown](https://fletcher.github.io/MultiMarkdown-6/MMD_Users_Guide.pdf), PHP Markdown Extra, [Quarto](https://quarto.org/docs/), MyST and [CriticMarkup](https://github.com/CriticMarkup/CriticMarkup-toolkit).

## Keep

| Area                | Features                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Attributes          | Spans, links, images, code, headings and display equations                                                                                  |
| Blocks              | Fenced Divs, columns, image grids, line blocks, definition lists                                                                            |
| Lists               | Fancy lists, example lists                                                                                                                  |
| Tables              | Merged cells, multiline and grid tables, captions                                                                                           |
| Inline              | Superscript, subscript, escaped spaces, smart punctuation, inline notes                                                                     |
| Embeds              | Embedded paragraphs and values of properties and table cells inside a sentence                                                              |
| Citations           | Bibliographies, CSL styles                                                                                                                  |
| Document references | Figures, tables, equations, listings, sections, subfigures, theorems, section numbers, caption lists, numbering that continues across notes |
| Placement           | Contents list, footnotes at a chosen place or in the margin, bibliography                                                                   |
| Writing help        | Completion, rename, footnote copy, paste, jump and renumber, list and table editing                                                         |

These need a stated reason to stay:

| Feature                                        | Why it stays                                                                  |
| ---------------------------------------------- | ----------------------------------------------------------------------------- |
| `{{TOC}}`                                      | MultiMarkdown syntax for placing a contents list inside a note                |
| Notes on code lines                            | Quarto's syntax. Elsewhere it is still a comment and a numbered list          |
| `emphasize-lines` on code                      | MyST's option name, written as a Pandoc attribute like the other code options |
| Tabs                                           | Useful on screen, and the content is still normal headings and text in Pandoc |
| Relative image sizes such as `![[a.png\|50%]]` | Extends Obsidian's own image size syntax                                      |
| Accept and reject revisions                    | Edits the CriticMarkup in a draft                                             |
| Nested Properties editor                       | Properties are part of the Markdown file                                      |
| Local numerals and text direction              | Not everyone writes in English, and the source does not change                |

## Removed

These show in a note exactly as written.

| Feature                                                             | Why                                                                                             |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Attributes after a block, `{:.class}`                               | Second way to write `{.class}`, which more apps and Obsidian plugins use                        |
| `[Heading]` as a link                                               | Obsidian has `[[#Heading]]`, with suggestions and backlinks                                     |
| `[text]{.mark}`                                                     | Obsidian has `==text==`                                                                         |
| Simple tables                                                       | Obsidian has pipe tables                                                                        |
| Raw HTML and LaTeX, `{=html}` and `{=latex}`                        | Obsidian already shows HTML, and the LaTeX was only for other apps                              |
| Title blocks, `% Title`                                             | Obsidian has Properties and the note's name                                                     |
| `{:toc}`                                                            | Second way to write `{{TOC}}`                                                                   |
| `{:footnotes}`                                                      | Replaced by `::: {#footnotes}`, which matches `::: {#refs}`                                     |
| Reusable attribute definitions, such as `{:important: .callout}`    | A class and CSS do nearly the same job                                                          |
| Multiple table bodies with `{: .tbody}`                             | Rarely needed                                                                                   |
| Glossaries, `[?term]`                                               | A link to a note, with Obsidian's hover preview, does it better                                 |
| Abbreviations, `*[HTML]: ...`                                       | Only hides the definition line, so readers gain nothing                                         |
| Carrying footnotes in Note Composer's **Extract current selection** | Relied on private parts of Obsidian. **Copy with footnotes** and **Paste with footnotes** do it |
| Property values in the text, `[%property]`                          | Replaced by `![[#:property]]`, which is a normal Obsidian link and also reads other notes       |

## Known differences from the specs

- Obsidian includes `{#sec:methods}` in a heading's name. The plugin hides it in the note and the Outline, but Obsidian's own heading links and search still show it. Attributes on the line above the heading avoid this.
- `$$x$$ {#eq:energy}` must be on one line. Obsidian does not end a multi-line equation when text follows the closing `$$`, so put the attributes on the next line there.
- Labels use a hyphen in a block ID, as in `^fig-flow`, because Obsidian allows no colon there. In an attribute they use a colon, as in `{#fig:flow}`.
- Obsidian's Outline lists the heading that names a theorem.
- `||` in a table is an empty cell, as in Obsidian. MultiMarkdown would merge the cells. Write `<` in the cell for that.
- Inserting a footnote is not a command here because Obsidian already has one.

## Will not add

- **Sidebars and panels**, such as a references list. They are not Markdown, and the note already shows its bibliography.
- **Export** to Word, PDF or ePub. It makes other files instead of improving the note.
- **Syntax that only other apps read**, such as `{=latex}`.
- **Reference manager features**, such as browsing a Zotero library.
- **Text color and highlight menus.** Use a class.
- **Second ways to write something**, such as MyST's `:::{note}`, list tables, and Quarto shortcodes.

## Before adding or removing anything

- **Adding:** check it against the rule. Say which problem it solves, and add a test.
- **Removing:** commit first. Then delete the code, tests and docs together.
