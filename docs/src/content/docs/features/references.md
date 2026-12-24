---
title: Document references and contents
---

## Cross-references

```md
## Methods {#sec:methods}

![Diagram](diagram.png){#fig:diagram}

See [@sec:methods] and [@fig:diagram].
```

Use `fig:`, `tbl:`, `eq:`, `lst:` or `sec:` aliases in an attribute list. Forward references work within the note. A section alias can go at the end of the heading or on the line above it. Table aliases can go on captions. Each target kind has its own sequence. The target's context determines its displayed numerals.

Place the cursor on a cross-reference ID or its directly written target ID and choose **Rename cross-reference**. Keep the existing prefix. The command updates the target and references in the current note in one undo step.

In Live Preview, references to unique headings and Obsidian block IDs use native link navigation. Ctrl-click or Cmd-click uses Obsidian's new-tab behavior for those links. References to generated targets and duplicate headings jump to their exact location in the current editor.

Use `[-@fig:diagram]` to omit the kind prefix. A prefix you write replaces the default one, so `[Plate @fig:diagram]` shows “Plate 1”. `@Fig:diagram` capitalizes the prefix, for the start of a sentence. Consecutive plain references of the same kind can share a prefix. Runs of three or more consecutive ordinals can become linked ranges. Ranges stop at chapter, subfigure and numeral-system boundaries. A group with both bibliography and document references remains literal. Unknown or ambiguous targets also remain visible. [pandoc-crossref labels and references](https://lierdakil.github.io/pandoc-crossref/#syntax)

## Links to headings

```md
See [Methods] or [the methods][Methods].

## Methods
```

A heading's name in brackets links to that heading. A link definition with the same name wins, and a name that matches no heading stays as written. The first of several equal headings is used. [Pandoc heading references](https://pandoc.org/MANUAL.html#extension-implicit_header_references)

## Chapters, panels and custom labels

Set `chapters: true` in note Properties to restart figure, table, equation and listing sequences at each chapter and prefix them with its number. `chaptersDepth` selects a heading level from 1 to 6 and defaults to 1. Set `figPrefix`, `tblPrefix`, `eqnPrefix`, `lstPrefix`, `secPrefix` or a theorem kind such as `thmPrefix` to customize a kind label. Each accepts a string or an array indexed by group size, using the last value for larger groups.

A figure-labelled Div can contain multiple standalone images followed by a caption paragraph. The group has one number. The panels use alphabetic suffixes, and an explicit panel alias makes that panel referenceable.

```md
::: {#fig:comparison}

![Before](before.png){#fig:before}

![After](after.png){#fig:after}

Comparison of the two results.

:::

See [@fig:comparison] and [@fig:before; @fig:after].
```

On a target, `number="10"` sets the sequence counter and `label="A"` sets a literal display label. The next ordinal is 11. A custom label prevents compression into a range. A section's custom label also supplies its chapter prefix. [pandoc-crossref subfigures](https://lierdakil.github.io/pandoc-crossref/#subfigures) · [Manual numbering](https://lierdakil.github.io/pandoc-crossref/#manual-numbering-adjustment)

## Theorems, definitions and proofs

```md
::: {#thm:pythagoras}

## Pythagoras

In a right triangle, $a^2 + b^2 = c^2$.

:::

::: {.proof}

Compare the areas of the squares.

:::

See [@thm:pythagoras].
```

The block shows “Theorem 1 (Pythagoras)”. The first heading is its name, and you can leave it out. Contents lists and section numbers skip that heading, but Obsidian's Outline still lists it.

| Prefix | Kind        | Prefix | Kind       |
| ------ | ----------- | ------ | ---------- |
| `thm:` | Theorem     | `cnj:` | Conjecture |
| `lem:` | Lemma       | `def:` | Definition |
| `cor:` | Corollary   | `exm:` | Example    |
| `prp:` | Proposition | `exr:` | Exercise   |

Each kind has its own sequence. A `.proof` has no number. Quarto writes these labels with a hyphen, as in `#thm-pythagoras`. Here they use a colon, like every other label. [Quarto theorems](https://quarto.org/docs/authoring/cross-references.html#theorems-and-proofs)

## Equation numbers

```md
---
autoEqnLabels: true
---

$$E = mc^2$$ {#eq:energy}

See [@eq:energy].
```

For an equation on several lines, put the attributes on the line after the closing `$$`. With `autoEqnLabels` enabled, unlabelled display equations share the same counter as explicitly labelled equations. Use an explicit alias to reference an equation. Existing MathJax tags keep their visible output. An explicit `label` sets a custom reference label. [pandoc-crossref equation labels](https://lierdakil.github.io/pandoc-crossref/#equation-labels)

Live Preview displays the number alongside Obsidian's native math widget.

## Table of contents and section numbering

Put `{{TOC}}` on its own line for a contents list. Use `{{TOC:2}}` for one level or `{{TOC:2-3}}` for a range. The **Insert contents list** command adds it below the current paragraph.

For a title or a numbered list, put attributes on the line above:

```md
{.numbered title="On this page"}
{{TOC}}
```

Set `toc_levels: "1,3..4"` in note Properties for TOCs without an explicit range. Native heading names stay intact. Generated links distinguish duplicate headings. A section embed lists headings in its selected scope and retains source numbering. [MultiMarkdown contents](https://fletcher.github.io/MultiMarkdown-6/syntax/index.html#tableofcontents)

```yaml
---
numberSections: true
sectionsDepth: -1
---
```

`sectionsDepth: -1` numbers all levels. A positive value sets the maximum level, and zero uses `chaptersDepth`. Attach `.unnumbered` or `{-}` to skip a section number. Use `.unnumbered .unlisted` or `.no_toc` to omit a heading from contents. Obsidian's Outline displays the section numbers for the saved note and keeps its native heading links. [pandoc-crossref section numbering](https://lierdakil.github.io/pandoc-crossref/#section-numbering)

## Caption lists

```md
\listoffigures

\listoftables

\listoflistings
```

Place each command on its own line. Lists share the document reference sequence. Set `lofTitle`, `lotTitle` or `lolTitle` to change a title. An empty title suppresses it, and a leading Markdown heading marker sets its level. A subfigure group contributes one caption. `hidden="true"` excludes a target or section from caption lists while keeping its content and reference number. A descendant can opt back in with `hidden="false"`. [pandoc-crossref caption lists](https://lierdakil.github.io/pandoc-crossref/#lists)
