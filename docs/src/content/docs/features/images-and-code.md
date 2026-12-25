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
![[diagram.png|How it works]] ^fig-diagram

See [[#^fig-diagram]].
```

A block ID that starts with `fig-` turns an image into a numbered figure, “Figure 1: How it works”, and the link shows “Figure 1”. The image's alias is the caption. A size such as `|300` or `|50%` can follow it. [Document references](../references/) lists what else you can number.

A Markdown image that stands alone and has alternative text gets a caption without a label. Add an escaped space after it to keep it inline, as in `![Diagram](diagram.png)\ `. [Pandoc implicit figures](https://pandoc.org/MANUAL.html#extension-implicit_figures)

Live Preview shows figure captions beside Obsidian's native image widget, with the image controls available.

## Code lines and listings

````md
```js {.numberLines .lineAnchors #lst:hello startFrom="7" caption="Example"}
console.log('Hello');
```

See [@lst:hello].
````

`.numberLines` shows the gutter. A positive `startFrom` changes the initial line number. `.lineAnchors` adds anchors in Reading View and PDF. Hyphenated class names also work. A labelled listing can display a plain-text `caption` below Obsidian's native editable code block in Live Preview. Native highlighting and copied code remain intact. [Pandoc code attributes](https://pandoc.org/MANUAL.html#extension-fenced_code_attributes) · [pandoc-crossref listing labels](https://lierdakil.github.io/pandoc-crossref/#code-block-labels)

## Notes on code lines

````md
```python
import sys  # <1>
print(sys.argv)  # <2>
```

1. Load the module.
2. Show the arguments.
````

End a line with a number in angle brackets, and explain it in a numbered list right below the code. The marker becomes a small number at the end of the line. The marker can be a comment, or stand alone in languages without comments, as in `{"a": 1} <1>`. Several lines can share a number, and a line can have several, as in `# <1> <2>`.

In Reading View, pointing at a number highlights its explanation, and the other way round. In Live Preview, pointing at a number shows the explanation, and the marker comes back while the cursor is on its line. The copy button leaves the markers out.

A marker whose number is not in the list stays as you wrote it. If you embed only the code block, without its list, its markers stay too. [Quarto code annotation](https://quarto.org/docs/authoring/code-annotation.html) · [AsciiDoc callouts](https://docs.asciidoctor.org/asciidoc/latest/verbatim/callouts/)

## File names and emphasized lines

````md
```python {filename="run.py" emphasize-lines="2,4-5"}
import sys
print(sys.argv)
```
````

`filename` appears above the code. `emphasize-lines` marks lines and ranges, counted from the first line of the block even with `startFrom`. In a block with emphasized lines, long lines scroll instead of wrapping in Reading View. [Quarto file names](https://quarto.org/docs/output-formats/html-code.html#code-filename) · [MyST line emphasis](https://mystmd.org/guide/code)
