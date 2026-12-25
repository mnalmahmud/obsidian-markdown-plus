---
title: Tables
---

## Merged cells

```md
| Region | Year | Count |
| ------ | ---- | ----- |
| North  | 2024 | 11    |
| ^      | 2025 | 12    |
| Total  | <    | 23    |
```

In a pipe table, a cell that holds only `<` joins the cell on its left, and a cell that holds only `^` joins the cell above it. Use both to merge a block of cells. The merged area must be a rectangle, and a header cell cannot reach into the rows below it. Marks that do not fit show as written. To show the character itself, write `\<` or `\^`.

In Live Preview, the table shows all of its cells while you edit it.

## Table values in the text

```markdown
| Region | Year | Count |
| ------ | ---- | ----- |
| North  | 2024 | 11    |
| ^      | 2025 | 12    |
| Total  | <    | 23    |

^tbl-visits

We had ![[#^tbl-visits:Total.Count]] visits, ![[#^tbl-visits:North.2025.Count]] of them in the north last year.
```

Give the table a block ID. After it, write `:`, the name of the row, a dot and the name of the column. The value reads as part of the sentence, keeps its bold text, links and math, and follows the table when it changes. Put a note's name before `#` to use a table from another note. Suggestions list the cells after `:`.

- The name of a row is the text in its first column. When several rows have the same name, add another cell of the row, like `North.2025.Count`. A merged cell counts in every row and column that it covers.
- Names ignore case. Leave out `[`, `]`, `|`, `#`, `^` and `\`.
- When no cell has the name, the text shows **No value for** and the name. When several do, it shows **Several values for**.

When you edit the text of a cell, the embeds that use it as a name change with it, in every note. This happens shortly after you stop typing. It does not work for a table that changed outside the Obsidian editor, or when rows or columns were added, removed or moved in the same moment. Those embeds then show **No value for**.

The cell can show a value of another table itself. When two tables show each other, the inner value appears as a link. `[[Results#^tbl-visits:Total.Count]]` without `!` is a link that opens the note at the table.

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

Align the cells with the dash runs. Put a blank line between rows, and dashed lines above and below the table. [Pandoc multiline tables](https://pandoc.org/MANUAL.html#extension-multiline_tables)

## Grid tables and captions

Native pipe tables and Pandoc multiline and grid tables share caption and attribute handling. Grid cells support spans and native blocks such as lists and paragraphs.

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
