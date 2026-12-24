---
title: Typography and revisions
---

## Scripts and escaped spaces

```md
x^2^ and H~2~O

Figure\ 2 stays together.
```

Use paired scripts so Obsidian's single-caret block IDs keep their meaning. Inside a script, escape spaces with a backslash. A backslash followed by a space produces a nonbreaking space in prose. Smart punctuation is optional in the plugin settings and changes the display. [Pandoc superscript and subscript](https://pandoc.org/MANUAL.html#superscripts-and-subscripts) · [Pandoc escaped spaces](https://pandoc.org/MANUAL.html#backslash-escapes)

## Abbreviations and glossaries

```md
*[HTML]: Hypertext Markup Language

A [?term] and an [?(inline term) Inline definition.].

[?term]: A reusable **definition**.
    A continuation line.
```

Abbreviation definitions are recognized and their uses remain ordinary prose. Glossary terms appear once in first-reference order. References can precede their definitions. Terms ignore case and normalize spaces. Missing and duplicate terms stay visible. Native reference-link definitions take precedence, so a lone destination such as `[?term]: target` retains its native meaning. [Pandoc abbreviations](https://pandoc.org/MANUAL.html#extension-abbreviations) · [MultiMarkdown glossaries](https://fletcher.github.io/MultiMarkdown-6/syntax/index.html#glossaries)

## Editorial revisions

```md
{++added++}
{--removed--}
{~~old~>new~~}
{>>review note<<}
{==highlight==}
```

Reading View and PDF show the marks, including both sides of a substitution. Live Preview reveals delimiters on selection. Standalone marks can cover multiple paragraphs. Use the **Accept** or **Reject** revision commands for the cursor, selection or entire note. A selection affects fully enclosed marks. Each command can be undone. Both decisions remove review notes and unwrap highlights. [CriticMarkup syntax](https://github.com/CriticMarkup/CriticMarkup-toolkit#the-basic-syntax)
