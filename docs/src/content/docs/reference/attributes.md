---
title: Attributes and references
description: Everything you can write in braces, and all forms of references with @.
---

Attributes are options in braces. They can hold a name (`#`), classes (`.`) and settings (`=`), in any order:

```md
{#fig:flow .wide title="Overview"}
```

## Where to put them

The place depends on what the attributes are for.

| For                                        | Place                                                    |
| ------------------------------------------ | -------------------------------------------------------- |
| Text                                       | Right after brackets: `[text]{.smallcaps}`               |
| A link, image or inline code               | Right after it: `` `n`{.variable} ``                     |
| A heading                                  | At the end of its line, or on the line above             |
| A paragraph, list, quote, table or callout | On the line directly above, without a blank line between |
| A table cell                               | Last in the cell: `Late {.red}`                          |
| A list item                                | First in the item: `- {.done} Item`                      |
| A code block                               | After the language                                       |
| A container                                | After the colons                                         |

## What you can use

| Attribute                                                                | Works on                      | Effect                                                    |
| ------------------------------------------------------------------------ | ----------------------------- | --------------------------------------------------------- |
| `.name`                                                                  | Everything                    | A class, for your theme or CSS snippets                   |
| `#name`                                                                  | Everything                    | A name to link to                                         |
| `title="…"`                                                              | Everything                    | The text shown when you point at it                       |
| `lang`, `dir`                                                            | Everything                    | [Language and direction](../../guide/languages/)          |
| `role`, `aria-…`                                                         | Everything                    | Hints for screen readers                                  |
| `width`                                                                  | Images, columns, header cells | A size, such as `50%` or `20rem`. In a table, `%` or `px` |
| `layout-ncol`                                                            | Containers                    | 1 to 12 [columns](../../guide/layout/#grids)              |
| `startFrom`, `filename`, `emphasize-lines`, `emphasize-words`, `caption` | Code blocks                   | [Code options](../../guide/code/)                         |
| `rel`, `hreflang`                                                        | Links                         | Details about the link                                    |
| `number="10"`                                                            | Numbered targets              | Continues counting from this number                       |
| `label="A"`                                                              | Numbered targets              | Shows this text instead of a number                       |
| `hidden="true"`                                                          | Numbered targets              | Leaves it out of `\listoffigures` and similar lists       |

These classes work without any CSS: `.underline`, `.smallcaps`, `.align-left`, `.align-center`, `.align-right`, `.align-justify`, `.columns`, `.panel-tabset`, `.unnumbered`, `.numberLines`, `.fold`, `.spoiler`, and the colors `.red`, `.orange`, `.yellow`, `.green`, `.cyan`, `.blue`, `.purple` and `.pink`.

For safety, attributes such as `onclick` and `style` are never used, and the braces stay visible.

## Classes for headings

| Write                     | Effect                       |
| ------------------------- | ---------------------------- |
| `{-}` or `{.unnumbered}`  | No section number            |
| `{.no_toc}`               | Not in the table of contents |
| `{.unnumbered .unlisted}` | Neither                      |

## References

A reference points at something with a name in braces, and shows its number.

| Write                      | Shows                                              |
| -------------------------- | -------------------------------------------------- |
| `[@fig:flow]`              | Figure 1                                           |
| `@fig:flow`                | Figure 1                                           |
| `[-@fig:flow]`             | 1                                                  |
| `[Plate @fig:flow]`        | Plate 1                                            |
| `@Fig:flow`                | With a capital letter, for the start of a sentence |
| `[@fig:a; @fig:b]`         | Figures 1, 2                                       |
| `[@fig:a; @fig:b; @fig:c]` | Figures 1–3                                        |

The part before the colon is the kind: `fig`, `tbl`, `lst`, `eq`, `sec`, `thm`, `lem`, `cor`, `prp`, `cnj`, `def`, `exm` or `exr`.

These references work inside one note. For another note, use a link such as `[[Report#^fig-flow]]`.

A reference shows as you typed it when its name doesn't exist, when two things have that name, or when it mixes figures and sources.
