---
title: Lists and line blocks
---

## Fancy lists

```md
(c) Third
(z) Fourth

ii. Second
iv. Third

#. First
#. Next
```

Alphabetic, Roman, parenthesized and automatic markers extend native ordered lists. The first marker sets the start. A list cannot start at a Roman numeral from 40 on, so that words such as “DC.” and “MD.” stay text. Obsidian's normal continuation rules determine later ordinals. Use two spaces after an uppercase letter and period. A nested ordered list starts at its style's first value. CSS Roman styles use decimal outside 1–3999. [Pandoc fancy lists](https://pandoc.org/MANUAL.html#extension-fancy_lists)

Enter continues the list and updates subsequent explicit markers. Obsidian's indent and outdent actions also update fancy markers, and undo restores the indentation and numbering together.

With Obsidian's **Smart lists** setting on, indenting, outdenting, or using **Move line up/down** on a fancy list item carries its continuation paragraphs and child lists. Pressing **Enter** at the end of a folded item starts a new item after the fold. With a text selection, only the selected lines change indentation. [Obsidian editor settings](https://obsidian.md/help/settings)

## Definition lists

```md
Term
: First definition.
: Another definition.

    Additional paragraph.
```

Terms occupy separate lines and can share definitions. Either `:` or `~` introduces a definition. Indented blocks and lazy continuations use native Markdown. [Pandoc definition lists](https://pandoc.org/MANUAL.html#extension-definition_lists)

## Example lists

```md
See (@first).

(@first) First example.
(@second) Second example.
```

Example labels resolve across the note, including forward references. A standalone repeated label reuses the first number. A reset such as `(10@first)` applies at the start of a list. Indent continuations by four spaces. [Pandoc numbered examples](https://pandoc.org/MANUAL.html#extension-example_lists)

## Line blocks

```md
| First **line**
|   Indented line
| Last line
```

Start each line with a pipe and a space. Line breaks and indentation are preserved. Native pipe tables take precedence when the source matches a table. [Pandoc line blocks](https://pandoc.org/MANUAL.html#extension-line_blocks)
