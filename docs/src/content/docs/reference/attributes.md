---
title: Attributes and references
description: Everything you can write in braces, and all forms of references with @.
---

Attributes are options in braces. They can hold a name, classes and settings, in any order:

```md
{#fig:flow .wide title="Overview"}
```

## Where to put them

| For                                        | Place                                                    |
| ------------------------------------------ | -------------------------------------------------------- |
| Text                                       | Right after brackets: `[text]{.smallcaps}`               |
| A link, image or inline code               | Right after it: `` `n`{.variable} ``                     |
| A heading                                  | At the end of its line, or on the line above             |
| A paragraph, list, quote, table or callout | On the line directly above, without a blank line between |
| A list item                                | First in the item: `- {.done} Item`                      |
| A code block                               | After the language                                       |
| A container                                | After the colons                                         |

## What you can use

| Attribute                                             | Works on         | Effect                                              |
| ----------------------------------------------------- | ---------------- | --------------------------------------------------- |
| `.name`                                               | Everything       | A class, for your theme or CSS snippets             |
| `#name`                                               | Everything       | A name to link to                                   |
| `title="…"`                                           | Everything       | The text shown when you point at it                 |
| `lang`, `dir`                                         | Everything       | [Language and direction](../../guide/languages/)    |
| `role`, `aria-…`                                      | Everything       | Hints for screen readers                            |
| `width`                                               | Images, columns  | A size, such as `50%` or `20rem`                    |
| `layout-ncol`                                         | Containers       | 1 to 12 [columns](../../guide/layout/#grids)        |
| `startFrom`, `filename`, `emphasize-lines`, `caption` | Code blocks      | [Code options](../../guide/code/)                   |
| `rel`, `hreflang`                                     | Links            | Details about the link                              |
| `number="10"`                                         | Numbered targets | Continues counting from this number                 |
| `label="A"`                                           | Numbered targets | Shows this text instead of a number                 |
| `hidden="true"`                                       | Numbered targets | Leaves it out of `\listoffigures` and similar lists |

These classes work without any CSS: `.underline`, `.smallcaps`, `.align-left`, `.align-center`, `.align-right`, `.align-justify`, `.columns`, `.panel-tabset`, `.unnumbered` and `.numberLines`.

Attributes that could run code, such as `onclick` or `style`, are never used. The braces then stay visible.

## Classes for headings

| Write                     | Effect                       |
| ------------------------- | ---------------------------- |
| `{-}` or `{.unnumbered}`  | No section number            |
| `{.no_toc}`               | Not in the table of contents |
| `{.unnumbered .unlisted}` | Neither                      |

## References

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

These references work inside one note. To refer to a target in another note, use a link such as `[[Report#^fig-flow]]`.

A reference stays visible as you wrote it when its target doesn't exist, when two targets have the same name, or when it mixes sources and numbered targets.
