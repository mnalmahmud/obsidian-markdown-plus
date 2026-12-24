---
title: Containers
---

## Fenced Divs

```md
::: {.summary lang=bn}

A **summary** with a [[Related note]].

:::
```

Open with at least three colons and an attribute list. Close with a bare fence of at least three colons. The fence lengths can differ. Use blank lines around the container. Divs can nest, and an unclosed Div extends to the end of its surrounding block. Content uses Obsidian's native Markdown, including wikilinks, callouts and embeds. Language and direction apply within the container. [Pandoc fenced Divs](https://pandoc.org/MANUAL.html#extension-fenced_divs)

## Columns

```md
:::: {.columns}
::: {.column width="40%"}
Left passage.
:::
::: {.column width="60%"}
Right passage.
:::
::::
```

The presentation column convention also works in notes. Columns wrap when space runs out. Percentage widths divide the space remaining after gaps. Explicit widths accept `px`, `em`, `rem`, `vw` or `ch`. [Columns in Beamer](https://quarto.org/docs/presentations/beamer.html#multiple-columns)

## Image grids

```md
::: {layout-ncol=2}

![Before](before.png)

![After](after.png)

:::
```

`layout-ncol` puts the blocks of a Div in 1 to 12 equal columns. Leave a blank line between blocks. It also works on a figure group such as `::: {#fig:comparison layout-ncol=2}`, whose caption goes below the grid. For columns of different widths, use `.columns`. [Quarto figure panels](https://quarto.org/docs/authoring/figures.html#figure-panels)

## Tabs

```md
::: {.panel-tabset}
## Summary
The main result.
## Details
Additional evidence.
:::
```

The first direct heading sets the tab level. Later headings at that level start tabs. Deeper headings stay in their panel. Content before the first heading stays outside the panels. Native heading names and links remain available. Use arrow keys, Home and End to move among tabs. PDF prints all panels with their headings. [Quarto tabsets](https://quarto.org/docs/output-formats/html-basics.html#tabsets)
