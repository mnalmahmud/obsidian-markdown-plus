# Scope

**Promise:** The useful features from every Markdown spec, working in Obsidian.

**For:** anyone who writes structured notes and documents in Obsidian, including papers and reports.

## The rule

A feature must **add Markdown syntax or help you write it**. It must also pass these checks:

1. Obsidian does not already do it well.
2. Its syntax comes from an existing Markdown spec or tool, if one has it. If none does, it needs a strong reason to exist.
3. There is only one way to write it.
4. It never breaks Obsidian's own links, headings, Properties or editing.

No spec comes first. Sources include CommonMark, GitHub, [Pandoc](https://pandoc.org/MANUAL.html#pandocs-markdown), [pandoc-crossref](https://lierdakil.github.io/pandoc-crossref/), [MultiMarkdown](https://fletcher.github.io/MultiMarkdown-6/MMD_Users_Guide.pdf), [kramdown](https://kramdown.gettalong.org/syntax.html), PHP Markdown Extra, [Quarto](https://quarto.org/docs/), MyST and [CriticMarkup](https://github.com/CriticMarkup/CriticMarkup-toolkit).

When several specs write the same feature differently, support one form: the one that fits Obsidian best and that most other apps read. When a spec and Obsidian disagree, Obsidian's behavior wins and the difference is documented.

## Keep

| Area                | Features                                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| Attributes          | Spans, links, images, code, headings and display equations                                           |
| Blocks              | Fenced Divs, columns, image grids, line blocks, definition lists, title blocks, raw HTML             |
| Lists               | Fancy lists, example lists                                                                           |
| Tables              | Simple, multiline and grid tables, captions                                                          |
| Inline              | Superscript, subscript, escaped spaces, smart punctuation, inline notes, heading links               |
| Citations           | Bibliographies, CSL styles                                                                           |
| Document references | Figures, tables, equations, listings, sections, subfigures, theorems, section numbers, caption lists |
| Placement           | Contents list, footnotes, bibliography                                                               |
| Writing help        | Completion, rename, footnote copy, paste, jump and renumber, list and table editing                  |

These need a stated reason to stay:

| Feature                                        | Why it stays                                                                  |
| ---------------------------------------------- | ----------------------------------------------------------------------------- |
| `{{TOC}}`                                      | MultiMarkdown syntax for placing a contents list inside a note                |
| `emphasize-lines` on code                      | MyST's option name, written as a Pandoc attribute like the other code options |
| Tabs                                           | Useful on screen, and the content is still normal headings and text in Pandoc |
| Relative image sizes such as `![[a.png\|50%]]` | Extends Obsidian's own image size syntax                                      |
| Accept and reject revisions                    | Edits the CriticMarkup in a draft                                             |
| Nested Properties editor                       | Properties are part of the Markdown file                                      |
| Local numerals and text direction              | Not everyone writes in English, and the source does not change                |

## Removed

These show in a note exactly as written.

| Feature                                                          | Why                                                             |
| ---------------------------------------------------------------- | --------------------------------------------------------------- |
| `{:toc}`                                                         | Second way to write `{{TOC}}`                                   |
| `{:footnotes}`                                                   | Replaced by `::: {#footnotes}`, which matches `::: {#refs}`     |
| Reusable attribute definitions, such as `{:important: .callout}` | A class and CSS do nearly the same job                          |
| Multiple table bodies with `{: .tbody}`                          | Rarely needed                                                   |
| Glossaries, `[?term]`                                            | A link to a note, with Obsidian's hover preview, does it better |
| Abbreviations, `*[HTML]: ...`                                    | Only hides the definition line, so readers gain nothing         |
| Property values in the text, `[%property]`                       | Other Markdown apps show it as written                          |

## Known differences from the specs

- Obsidian includes `{#sec:methods}` in a heading's name. The plugin hides it in the note and the Outline, but Obsidian's own heading links and search still show it. Attributes on the line above the heading avoid this.
- `$$x$$ {#eq:energy}` must be on one line. Obsidian does not end a multi-line equation when text follows the closing `$$`, so put the attributes on the next line there.
- A title block shows its title, authors and date. It does not set Obsidian Properties.
- Theorem labels use a colon, as in `#thm:line`, to match `#fig:` and `#sec:`. Quarto uses a hyphen.
- Obsidian's Outline lists the heading that names a theorem.
- `||` in a table is an empty cell, as in Obsidian. MultiMarkdown would merge the cells. Use a grid table for that.
- Inserting a footnote is not a command here because Obsidian already has one.

## Will not add

- **Sidebars and panels**, such as a references list. They are not Markdown, and the note already shows its bibliography.
- **Export** to Word, PDF or ePub. It makes other files instead of improving the note.
- **Reference manager features**, such as browsing a Zotero library.
- **Text color and highlight menus.** Use a class.

- **Second ways to write something**, such as MyST's `:::{note}`, list tables, and Quarto shortcodes.

## Before adding or removing anything

- **Adding:** check it against the rule. Link the section of the spec it comes from and add a case to `tests/conformance.mjs`, which covers only 8 syntax cases today.
- **Removing:** commit first. Then delete the code, tests and docs together.
