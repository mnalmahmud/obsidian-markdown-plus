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

## Table footers

```md
+-------+-------+
| Item  | Count |
+=======+=======+
| A     | 2     |
+-------+-------+
| B     | 3     |
+=======+=======+
| Total | 5     |
+=======+=======+
```

In a grid table, put `=` lines above and below the last rows to make them the footer. [Pandoc grid tables](https://pandoc.org/MANUAL.html#extension-grid_tables)
