---
title: Citations
---

```md
---
bibliography: references.bib
csl: apa
---

See [@smith2024, pp. 12-15; -@doe2025].
@smith2024 discusses the result.

::: {#refs}

## Bibliography

:::
```

Set defaults in plugin settings or override them in a note. Refer to vault-relative BibTeX, BibLaTeX or CSL JSON files. Choose the bundled `apa`, `ieee` or `chicago` style, or point `csl` at a local CSL file. Set `nocite: '@*'` to include uncited entries. Use the `#refs` Div for bibliography placement. The default placement is the end of the note.

Note-based styles share Obsidian's footnote sequence. Undefined keys remain visible. Citations inside native links remain literal. Affixes support CSL-compatible emphasis and scripts. Unsupported rich affixes remain visible with a diagnostic. Type `@` to suggest keys, and hover over a rendered citation to see its entry. [Pandoc citations](https://pandoc.org/MANUAL.html#citations) · [CSL styles](https://citationstyles.org/)
