---
title: Attributes
---

## Blocks and spans

```md
## Methods {#sec:methods .centered}

## Preface {-}

{.centered}
A centered paragraph.

[Key result]{.underline} and [Details](methods.md){title="Study methods"}.

`n`{.variable}
```

Put block attributes on the preceding line, directly above the block. A blank line breaks attachment. A heading also accepts them at the end of its own line, which other apps read too. Notes and the Outline hide them there, but Obsidian includes them in the heading's name, so its own heading links and search still show them. To keep the name clean, put them on the line above. Spans use brackets followed by attributes. Links, images and code can take trailing attributes. `.underline`, `.smallcaps` and `.mark` work without any CSS. Other class names use your theme or CSS snippets.

Native reference-link definitions take precedence over spans and citations, including forward definitions. Attributes can still style the resolved link. [Pandoc heading attributes](https://pandoc.org/MANUAL.html#extension-header_attributes) · [Pandoc link attributes](https://pandoc.org/MANUAL.html#extension-link_attributes) · [Pandoc spans](https://pandoc.org/MANUAL.html#extension-bracketed_spans)

## Attributes after a block

```md
This paragraph has a class and a title.
{:.highlight title="Specific"}

This is **important**{:.highlight}.

- {:.done} Styled item
```

Start the list with `{:` to attach it to the block above. A list attaches to a directly adjacent block. The preceding block wins when both qualify. Classes accumulate, and an explicit `class="…"` resets earlier classes. Several lists in a row apply in order. A list immediately after a list marker applies to the item. `{::}` separates inline spans.

To give many blocks the same look, give them the same class and style it with CSS.

Native heading and block IDs take precedence. Custom IDs and block accessibility attributes apply in Reading View and PDF. Live Preview preserves editor IDs and roles. Allowed attributes include classes, nonconflicting IDs, `title`, `lang`, `dir`, `role`, `rel`, `hreflang`, `aria-*` and column widths. Unsafe applications and malformed quoted lists remain visible. [kramdown inline attribute lists](https://kramdown.gettalong.org/syntax.html#inline-attribute-lists)
