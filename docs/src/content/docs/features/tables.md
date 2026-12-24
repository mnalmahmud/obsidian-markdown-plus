---
title: Tables
---

## Simple tables

```md
Item     Count
-------  -----
A        2
B        3
-------  -----
```

Align the cells with the dash runs in the header separator. [Pandoc simple tables](https://pandoc.org/MANUAL.html#extension-simple_tables)

## Multiline tables

```md
----------------------
Item     Description
-------  -------------
A        First line
         Second line

B        Another row
----------------------
```

Use outer dashed lines and blank lines between rows. [Pandoc multiline tables](https://pandoc.org/MANUAL.html#extension-multiline_tables)

## Grid tables and captions

Native pipe tables and Pandoc simple, multiline and grid tables share caption and attribute handling. Grid cells support spans and native blocks such as lists and paragraphs.

```md
+-------+-------+
| Item  | Count |
+=======+=======+
| A     | 2     |
+-------+-------+

Table: Inventory {#tbl:inventory}

See [@tbl:inventory].
```

Place `Table:`, `table:` or `:` beside the table, with at most one blank line between them. A preceding table wins if both adjacent blocks are tables. Caption attributes apply to the table. [Pandoc tables](https://pandoc.org/MANUAL.html#tables) · [pandoc-crossref table labels](https://lierdakil.github.io/pandoc-crossref/#table-labels)

In Live Preview, contiguous pipe tables keep Obsidian's native cell editor and table controls, including tables with captions, footnotes, citations, and cross-references. Opening a cell shows its original Markdown. Click the caption to edit its Markdown.

## Table sections

```md
| Item | Count |
| --- | ---: |
| A | 2 |
{: .tbody}
| B | 3 |
{: .tfoot .totals}
| Total | 5 |
```

Write `{: .tbody}` to start another body and `{: .tfoot}` to start the final footer. The structural class must appear directly in the annotation. Other classes, reusable definitions and language attributes can style the group.

Kramdown uses separator rows. Extended Markdown uses explicit attributes so that cells containing `---` or `===` stay ordinary data in Obsidian. Put the annotation directly between pipe rows, after a full grid border, or between complete rows in simple and multiline tables. Keep spanning cells intact and place the footer last. [kramdown table sections](https://kramdown.gettalong.org/syntax.html#tables)

In Live Preview, click a cell or choose **Edit cell** from its context menu to open that cell's Markdown in the editor. The same menu can insert, move, delete, or sort rows within the selected body. Column actions insert, move, delete, or align the selected column across the header, every body, and the footer.
