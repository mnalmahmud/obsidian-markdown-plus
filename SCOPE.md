# Scope

**Promise:** Better Markdown in Obsidian, using Pandoc's syntax wherever Pandoc has one.

**For:** anyone who writes structured notes and documents in Obsidian, including papers and reports.

## The rule

A feature must **add Markdown syntax or help you write it**. It must also pass these checks:

1. Obsidian does not already do it well.
2. It uses the syntax in the [Pandoc manual](https://pandoc.org/MANUAL.html#pandocs-markdown) or [pandoc-crossref](https://lierdakil.github.io/pandoc-crossref/) if they have one. If they do not, it needs a strong reason to exist.
3. There is only one way to write it.
4. It never breaks Obsidian's own links, headings, Properties or editing.

When Pandoc and Obsidian disagree, Obsidian's behavior wins and the difference is documented.

## Keep

| Area                | Features                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------ |
| Attributes          | Spans, links, images, code and headings                                                    |
| Blocks              | Fenced Divs, columns, line blocks, definition lists                                        |
| Lists               | Fancy lists, example lists                                                                 |
| Tables              | Simple, multiline and grid tables, captions                                                |
| Inline              | Superscript, subscript, escaped spaces, smart punctuation, inline notes                    |
| Citations           | Bibliographies, CSL styles                                                                 |
| Document references | Figures, tables, equations, listings, sections, subfigures, section numbers, caption lists |
| Writing help        | Completion, rename, footnote copy and paste, list and table editing                        |

These have no Pandoc syntax, or are not syntax at all. Each stays for a stated reason:

| Feature                                        | Why it stays                                                                  |
| ---------------------------------------------- | ----------------------------------------------------------------------------- |
| `{{TOC}}`                                      | Pandoc has no marker for placing a contents list inside a note                |
| Tabs                                           | Useful on screen, and the content is still normal headings and text in Pandoc |
| Relative image sizes such as `![[a.png\|50%]]` | Extends Obsidian's own image size syntax                                      |
| Accept and reject revisions                    | Edits the CriticMarkup in a draft                                             |
| Nested Properties editor                       | Properties are part of the Markdown file                                      |
| Local numerals and text direction              | Not everyone writes in English, and the source does not change                |

## Change

| Today                                  | Change to                   | Why                                              |
| -------------------------------------- | --------------------------- | ------------------------------------------------ |
| Footnote placement with `{:footnotes}` | `::: {#footnotes}`          | Matches bibliography placement, `::: {#refs}`    |
| Table footers with `{: .tfoot}`        | Pandoc's grid table footers | Pandoc already has a syntax. Not yet tested here |

Remove the old form only after the new one works.

## Remove

| Feature                                                          | Why                                                             |
| ---------------------------------------------------------------- | --------------------------------------------------------------- |
| `{:toc}`                                                         | Second way to write `{{TOC}}`                                   |
| Reusable attribute definitions, such as `{:important: .callout}` | A class and CSS do nearly the same job                          |
| Multiple table bodies with `{: .tbody}`                          | Rarely needed                                                   |
| Glossaries, `[?term]`                                            | A link to a note, with Obsidian's hover preview, does it better |
| Abbreviations, `*[HTML]: ...`                                    | Only hides the definition line, so readers gain nothing         |
| Property values in the text, `[%property]`                       | Pandoc and other Markdown apps show it as written               |

`{:toc}` is also the only way to get a numbered contents list, so add that option to `{{TOC}}` first.

## Fix first

The Properties editor rewrites people's notes, so these two bugs in `src/features/properties/source.ts` come before new features:

1. Removing a nested value that is reused elsewhere (`&x` and `*x`) can leave all of the note's Properties unreadable.
2. Changing a value that has a comment after it to text starting with `---` saves the comment as part of the value.

## Add next

1. **Footnote commands:** insert a footnote, jump between the reference and its text, and renumber.
2. **Contents list:** a command that inserts `{{TOC}}`, plus title and numbered-list options.
3. **Missing Pandoc syntax**, in the order below.

Tested on 2026-12-24 with the parser from Obsidian 1.14.5. None of these forms work yet.

| Priority | Pandoc syntax                                          | Today                                                               |
| -------- | ------------------------------------------------------ | ------------------------------------------------------------------- |
| 1        | `## Methods {#sec:methods}` and `## Preface {-}`       | Only attributes on the line above work, which Pandoc does not read  |
| 1        | `$$x$$ {#eq:energy}`                                   | Only attributes on the next line work                               |
| 2        | `See [My Heading].` as a link to that heading          | Shown as plain text                                                 |
| 2        | `` `<b>x</b>`{=html} `` and ` ```{=latex} ` raw blocks | Shown as code, with the marker visible or used as the language name |
| 3        | `% Title` and `% Author` title block                   | Shown as plain text                                                 |

Heading attributes need a design decision first. Obsidian includes `{#sec:methods}` in the heading's name, which affects heading links and the Outline.

To check in the app: `![A](a.png){width=50%}` is parsed, but the code sets a `width` attribute instead of a style, so it may not resize the image.

## Will not add

- **Sidebars and panels**, such as a references list. They are not Markdown, and the note already shows its bibliography.
- **Export** to Word, PDF or ePub. It makes other files instead of improving the note.
- **Reference manager features**, such as browsing a Zotero library.
- **Text color and highlight menus.** Use a class.

## Before adding or removing anything

- **Adding:** check it against the rule. If it is Pandoc syntax, link the manual section and add a case to `tests/conformance.mjs`, which covers only 8 syntax cases today.
- **Removing:** commit first. Then delete the code, tests and docs together.
