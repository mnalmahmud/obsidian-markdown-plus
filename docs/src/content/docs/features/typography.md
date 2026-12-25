---
title: Typography and revisions
---

## Scripts and escaped spaces

```md
x^2^ and H~2~O

Figure\ 2 stays together.
```

Use paired scripts so Obsidian's single-caret block IDs keep their meaning. Inside a script, escape spaces with a backslash. A backslash followed by a space produces a nonbreaking space in prose. Smart punctuation is optional in the plugin settings and changes the display. [Pandoc superscript and subscript](https://pandoc.org/MANUAL.html#superscripts-and-subscripts) · [Pandoc escaped spaces](https://pandoc.org/MANUAL.html#backslash-escapes)

## Editorial revisions

```md
{++added++}
{--removed--}
{~~old~>new~~}
{>>review note<<}
{==highlight==}
```

Reading View and PDF show the marks, including both sides of a substitution. Live Preview reveals delimiters on selection. Standalone marks can cover multiple paragraphs. Use the **Accept** or **Reject** revision commands for the cursor, selection or entire note. A selection affects fully enclosed marks. Each command can be undone. Both decisions remove review notes and unwrap highlights. [CriticMarkup syntax](https://github.com/CriticMarkup/CriticMarkup-toolkit#the-basic-syntax)
