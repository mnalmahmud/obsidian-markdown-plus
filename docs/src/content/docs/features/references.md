---
title: Document references and contents
---

## Numbered figures, tables, equations and more

````md
![[diagram.png|How it works]] ^fig-diagram

```mermaid
graph TD
A --> B
```

Figure: The review steps

^fig-review

See [[#^fig-diagram]], [[#^fig-review]] and [[Other note#^tbl-results]].
````

Give a block an Obsidian block ID that starts with one of these prefixes. The block gets a number, and links to it show that number. They stay normal Obsidian links, so suggestions after `[[#^`, hover previews, backlinks and links from other notes keep working. A link with its own text, such as `[[#^fig-diagram|this diagram]]`, keeps that text.

| Block ID                                                                       | What it numbers                                                       | Caption                                                   |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------- | --------------------------------------------------------- |
| `^fig-…`                                                                       | An image, embed, diagram, code block, table, equation, callout or Div | The image's alias, or a `Figure: …` line beside the block |
| `^tbl-…`                                                                       | A table                                                               | A `Table: …` line beside the table                        |
| `^lst-…`                                                                       | A code block                                                          | A `Listing: …` line beside the code, or its `caption`     |
| `^eq-…`                                                                        | A `$$` equation                                                       | None                                                      |
| `^thm-…`, `^lem-…`, `^cor-…`, `^prp-…`, `^cnj-…`, `^def-…`, `^exm-…`, `^exr-…` | A callout or Div                                                      | The callout's title, as in `> [!theorem] Pythagoras`      |

Put the ID after an image on the same line, or on its own line below any block. It can also end the caption line. Without such an ID, a `Figure: …` or `Listing: …` line is normal text. Each kind has its own sequence.

## Embeds inside a sentence

```md
The limit is ![[Rules#^max]] per day.
```

A paragraph that you embed by its block ID inside other text reads as part of that text. Write a value once, and use it in any sentence. Hover the text to open its source. An embed on a line of its own keeps Obsidian's look, and so does an embedded list, table, image, equation, heading or whole note.

## Embed a range of blocks

```md
![[Rules#^start..^end]]
```

Write two block IDs with `..` between them to embed both blocks and everything between them. The embed follows changes in the source note, and numbered figures, tables and footnotes keep the numbers they have there. For a range from the same note, leave out the note's name. A normal link such as `[[Rules#^start..^end]]` opens the note at the first block, and its hover preview shows the range.

Both blocks need an ID. Type `![[Rules#^` and pick a block to let Obsidian add one. After `..`, the suggestions list the IDs that the note already has. The blocks can also be inside a callout or quote. A range within one callout shows only its content, without the frame. Links and embeds of one block inside a callout work too, and the suggestions after `#^` list the IDs there.

If one of the IDs does not exist, the embed says so.

## Labels in attributes

```md
## Methods {#sec:methods}

![Diagram](diagram.png){#fig:diagram}

See [@sec:methods] and [@fig:diagram].
```

Labels in an attribute list use a colon and `[@…]` references. Use them for what a block ID cannot do: number a section, group references such as `[@fig:a; @fig:b]`, or set your own `label` or `number`. These references work within one note. A section label can go at the end of the heading or on the line above it.

Place the cursor on a cross-reference ID or its directly written target ID and choose **Rename cross-reference**. Keep the existing prefix. The command updates the target and references in the current note in one undo step.

In Live Preview, references to unique headings and Obsidian block IDs use native link navigation. Ctrl-click or Cmd-click uses Obsidian's new-tab behavior for those links. References to generated targets and duplicate headings jump to their exact location in the current editor.

Use `[-@fig:diagram]` to omit the kind prefix. A prefix you write replaces the default one, so `[Plate @fig:diagram]` shows “Plate 1”. `@Fig:diagram` capitalizes the prefix, for the start of a sentence. Consecutive plain references of the same kind can share a prefix. Runs of three or more consecutive ordinals can become linked ranges. Ranges stop at chapter, subfigure and numeral-system boundaries. A group with both bibliography and document references remains literal. Unknown or ambiguous targets also remain visible. [pandoc-crossref labels and references](https://lierdakil.github.io/pandoc-crossref/#syntax)

## Chapters, panels and custom labels

Set `chapters: true` in note Properties to restart figure, table, equation and listing sequences at each chapter and prefix them with its number. `chaptersDepth` selects a heading level from 1 to 6 and defaults to 1. Set `figPrefix`, `tblPrefix`, `eqnPrefix`, `lstPrefix`, `secPrefix` or a theorem kind such as `thmPrefix` to customize a kind label. Each accepts a string or an array indexed by group size, using the last value for larger groups.

A figure-labelled Div can contain any blocks, followed by a caption paragraph. Several standalone images in it become panels. The group has one number. The panels use alphabetic suffixes, and a label on a panel lets you link to it.

```md
::: {layout-ncol=2}

![[before.png|Before]] ^fig-before

![[after.png|After]] ^fig-after

Comparison of the two results.

:::

^fig-comparison

See [[#^fig-comparison]] and [[#^fig-before]].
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

Each kind has its own sequence. A `.proof` has no number. A callout works too, as in `> [!theorem] Pythagoras` with `^thm-pythagoras` below it, and shows “Theorem 1: Pythagoras”. [Quarto theorems](https://quarto.org/docs/authoring/cross-references.html#theorems-and-proofs)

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

`sectionsDepth: -1` numbers all levels. A positive value sets the maximum level, and zero uses `chaptersDepth`. Attach `.unnumbered` or `{-}` to skip a section number. Use `.unnumbered .unlisted` or `.no_toc` to omit a heading from contents. Reading View, Live Preview and PDF show the numbers beside the headings, and Obsidian's Outline shows them for the saved note and keeps its native heading links. [pandoc-crossref section numbering](https://lierdakil.github.io/pandoc-crossref/#section-numbering)

## Numbering that continues across notes

```yaml
---
continues: "[[Chapter 1]]"
---
```

Put this in the Properties of the later note. Figures, tables, equations, code listings, theorems and sections are then numbered as if both notes were one document. If Chapter 1 ends with Figure 4, this note starts with Figure 5. Each note can continue the one before it, for as many notes as you like. A link that starts with `../` or `./` works when only one note in the vault fits the rest of it. When you add a figure to an earlier note, the later ones follow.

Footnotes, citations and example lists start again in every note. Other settings, such as `numberSections` and `chapters`, belong to each note, so set them in all of them.

If the link leads to no note, or the notes continue each other in a loop, numbering starts at 1. Open the note and run the **Show Markdown diagnostics** command to see why.

## Caption lists

```md
\listoffigures

\listoftables

\listoflistings
```

Place each command on its own line. Lists share the document reference sequence. Set `lofTitle`, `lotTitle` or `lolTitle` to change a title. An empty title suppresses it, and a leading Markdown heading marker sets its level. A subfigure group contributes one caption. `hidden="true"` excludes a target or section from caption lists while keeping its content and reference number. A descendant can opt back in with `hidden="false"`. [pandoc-crossref caption lists](https://lierdakil.github.io/pandoc-crossref/#lists)
