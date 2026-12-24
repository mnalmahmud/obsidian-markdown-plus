---
title: Images and code
---

## Responsive image dimensions

```md
![[diagram.png|50%]]

![Diagram|20rem](diagram.png)
```

Extended Markdown adds relative sizing to Obsidian's native image syntax. Existing pixel sizes, links and aliases keep their meaning. [Obsidian image embeds](https://help.obsidian.md/embeds#Embed+an+image+in+a+note)

A Markdown image can also take a width as an attribute, as in `![Diagram](diagram.png){width=50%}`. [Pandoc link attributes](https://pandoc.org/MANUAL.html#extension-link_attributes)

On Obsidian versions with native image resize controls, dragging the handle or pressing **+** or **−** on a selected image keeps its original width unit, alias and explicit height. Choose **Reset size** from the image menu or press **0** on the selected image to clear its dimensions and keep the alias. [Obsidian image controls](https://obsidian.md/changelog/2026-07-14-desktop-v1.13.2/)

## Figures

```md
![A **caption**](diagram.png){#fig:diagram}

See [@fig:diagram].
```

A standalone Markdown image with alternative text becomes a figure with a caption. Wikilink aliases stay native. Add an escaped space after a Markdown image to keep it inline, as in `![Diagram](diagram.png)\ `. [Pandoc implicit figures](https://pandoc.org/MANUAL.html#extension-implicit_figures) · [pandoc-crossref figure labels](https://lierdakil.github.io/pandoc-crossref/#image-labels)

Live Preview shows figure captions beside Obsidian's native image widget, with the image controls available.

## Code lines and listings

````md
```js {.numberLines .lineAnchors #lst:hello startFrom="7" caption="Example"}
console.log('Hello');
```

See [@lst:hello].
````

`.numberLines` shows the gutter. A positive `startFrom` changes the initial line number. `.lineAnchors` adds anchors in Reading View and PDF. Hyphenated class names also work. A labelled listing can display a plain-text `caption` below Obsidian's native editable code block in Live Preview. Native highlighting and copied code remain intact. [Pandoc code attributes](https://pandoc.org/MANUAL.html#extension-fenced_code_attributes) · [pandoc-crossref listing labels](https://lierdakil.github.io/pandoc-crossref/#code-block-labels)

## File names and emphasized lines

````md
```python {filename="run.py" emphasize-lines="2,4-5"}
import sys
print(sys.argv)
```
````

`filename` appears above the code. `emphasize-lines` marks lines and ranges, counted from the first line of the block even with `startFrom`. In a block with emphasized lines, long lines scroll instead of wrapping in Reading View. [Quarto file names](https://quarto.org/docs/output-formats/html-code.html#code-filename) · [MyST line emphasis](https://mystmd.org/guide/code)

## Raw HTML and other formats

````md
Press `<kbd>Ctrl</kbd>`{=html} now.

```{=html}
<details><summary>More</summary>Text</details>
```

```{=latex}
\newpage
```
````

Raw HTML is shown, with the same safety cleaning Obsidian applies to HTML in a note. Text for another format, such as LaTeX, stays in the source and is left out of the rendered note. [Pandoc raw attributes](https://pandoc.org/MANUAL.html#extension-raw_attribute)
