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

On Obsidian 1.15.1, Note Composer's **Extract current selection** carries required footnote definitions, including dependencies, into new or existing notes. A moved definition is copied back into the original note if it is still needed there. When the destination already uses a footnote ID, only the incoming definition and its references are renamed. On older versions without this integration, use **Copy with footnotes** and **Paste with footnotes**.

Choose **Paste with footnotes** to insert that Markdown and append the definitions to the destination note. If a footnote ID is already in use, the pasted references and their definition receive a free ID. The whole paste is one undo step.

Type `[^` to find existing footnote IDs by name or definition text. To rename a footnote, place the cursor on its ID in a reference or definition and choose **Rename footnote** from the editor menu or command palette. Rename updates the definition and its references in one undo step.

**Jump between footnote reference and text** moves the cursor from a reference to its text, or from the text to its first reference. **Renumber footnotes** gives footnotes such as `[^7]` the numbers that readers see. Names such as `[^source]` stay the same. To add a footnote, use Obsidian's own **Insert footnote** command.

## Footnote placement

```md
A claim[^note].

::: {#footnotes}
:::

Text after the footnote section.

[^note]: Supporting detail.
```

The first empty `::: {#footnotes}` block holds all of the note's footnotes, including later references and inline notes. This works like Pandoc's `::: {#refs}` for the bibliography, but Pandoc itself does not know the name. Write a heading above the block, not inside it. If placement is unavailable, the footnotes stay at the end.
