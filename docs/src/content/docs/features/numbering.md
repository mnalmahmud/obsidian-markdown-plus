---
title: Numbering and footnotes
---

## Localized ordinals

```md
::: {lang=bn}

5. First
9. Second
2. Third

:::
```

The list displays ৫, ৬ and ৭. The first marker sets the value, and nested lists inherit the parent convention. Set `lang` in note Properties for a whole note or on a fenced Div for a region. Automatic numbering favors native locale numerals. For example, `ar` uses Arabic-Indic digits and `fa` uses Extended Arabic-Indic digits. Unresolved context falls back to Latin decimal.

Use `-u-nu-` to select a numbering system explicitly. `ar-u-nu-latn` keeps Arabic language context and uses Latin digits. `en-u-nu-roman` selects Roman numerals. `hanidec` gives 一二 for 12, while `hans` and `hant` give 十二. `native`, `traditio` and `finance` select locale conventions. Existing CSS list styles remain in effect unless a numeral system is explicit.

Set `dir: rtl` in note Properties or `dir=rtl` on a Div to change direction independently. `ltr` and `auto` are also accepted. Use **Show Markdown diagnostics** to inspect the selected system and fallback. [Unicode numbering systems](https://www.unicode.org/reports/tr35/tr35-numbers.html#Numbering_Systems) · [Unicode locale identifiers](https://www.unicode.org/reports/tr35/tr35.html#Unicode_locale_identifier)

## Live Preview footnotes

```md
A named note[^42] and an inline note^[Explanation.].

[^42]: A named definition.
```

The reference order determines the displayed ordinal. The first reference supplies the numeral convention for every occurrence and the definition. The cursor reveals the original syntax. Modified-click navigates between named references and definitions. Hover an inline reference to preview it, or click to edit it. [Obsidian footnotes](https://help.obsidian.md/syntax#Footnotes) · [Pandoc inline notes](https://pandoc.org/MANUAL.html#extension-inline_notes)

Select Markdown containing named footnote references and choose **Copy with footnotes** from the editor menu or command palette. The clipboard gets the selected Markdown and the required definitions, including any notes those definitions reference. Repeated references share one copied definition. Definitions from blockquotes are copied as standalone footnotes.

Choose **Paste with footnotes** to insert that Markdown and append the definitions to the destination note. If a footnote ID is already in use, the pasted references and their definition receive a free ID. The whole paste is one undo step. Obsidian's own **Extract current selection** leaves footnote definitions behind, so use these two commands to move text that has footnotes.

To rename a footnote, place the cursor on its ID in a reference or definition and choose **Rename footnote** from the editor menu or command palette. Rename updates the definition and its references in one undo step.

**Jump between footnote reference and text** moves the cursor from a reference to its text, or from the text to its first reference. **Renumber footnotes** gives footnotes such as `[^7]` the numbers that readers see. Names such as `[^source]` stay the same. To add a footnote, use Obsidian's own **Insert footnote** command.

## Margin notes

```md
---
footnotes: margin
---

The survey ran for six weeks[^dates].

[^dates]: From May to June 2025.
```

With `footnotes: margin` in Properties, footnotes stand in the margin beside the text that refers to them, in Reading View, Live Preview and PDFs. To move only some notes, leave the property out and write `{.margin}` after them, as in `^[A short remark.]{.margin}` or `[^dates]{.margin}`.

Notes need room. In a narrow pane, in an embed and on a phone, they are normal footnotes at the end. So are notes that contain a list, table, code block or another footnote, notes whose reference is in a table, heading, quote, callout or Div, and notes that a citation style makes.

## Footnote placement

```md
A claim[^note].

::: {#footnotes}
:::

Text after the footnote section.

[^note]: Supporting detail.
```

The first empty `::: {#footnotes}` block holds all of the note's footnotes, including later references and inline notes. This works like Pandoc's `::: {#refs}` for the bibliography, but Pandoc itself does not know the name. Write a heading above the block, not inside it. If placement is unavailable, the footnotes stay at the end.
