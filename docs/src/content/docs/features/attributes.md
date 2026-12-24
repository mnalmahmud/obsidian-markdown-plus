---
title: Attributes
---

## Blocks and spans

```md
{.centered}
## Methods

[Key result]{.underline} and [Details](methods.md){title="Study methods"}.

`n`{.variable}
```

Put Pandoc-style block attributes on the preceding line, directly above the block. This keeps attributes out of native heading names and Obsidian's Outline. A blank line breaks attachment. Spans use brackets followed by attributes. Links, images and code can take trailing attributes. Class names use your theme or CSS snippets.

Native reference-link definitions take precedence over spans, citations and substitutions, including forward definitions. Attributes can still style the resolved link. [Pandoc heading attributes](https://pandoc.org/MANUAL.html#extension-header_attributes) · [Pandoc link attributes](https://pandoc.org/MANUAL.html#extension-link_attributes) · [Pandoc spans](https://pandoc.org/MANUAL.html#extension-bracketed_spans)

## Reusable attributes

```md
{:base: .bordered title="General"}
{:important: base .highlight}

This paragraph uses a reusable definition.
{:important title="Specific"}

This is **important**{:important}.

- {:important} Styled item
```

Definitions are local to the source note, including its section embeds. Names are case-sensitive. Forward and nested references work. Repeated definitions combine in source order. Classes accumulate and direct values override inherited values. Within one sequence, an explicit `class="…"` resets earlier direct classes. Consecutive block lists merge into one sequence. Consecutive inline lists apply in order.

A block list attaches to a directly adjacent block. The preceding block wins when both qualify. Extended Markdown follows the manual's adjacency rule, while kramdown 2.5.2 can attach across blank lines. Inline lists attach immediately after their target. `{::}` separates inline spans. An attribute list immediately after a list marker applies to the item.

Native heading and block IDs take precedence. Custom IDs and block accessibility attributes apply in Reading View and PDF. Live Preview preserves editor IDs and roles. Allowed attributes include classes, nonconflicting IDs, `title`, `lang`, `dir`, `role`, `rel`, `hreflang`, `aria-*` and column widths. Unsafe applications and malformed quoted lists remain visible. Missing and circular references generate diagnostics. [kramdown attribute definitions](https://kramdown.gettalong.org/syntax.html#attribute-list-definitions) · [kramdown inline attribute lists](https://kramdown.gettalong.org/syntax.html#inline-attribute-lists)
