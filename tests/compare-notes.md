Term
: Definition with [@smith2024, p. 3] and ^[an inline note].

Other
~ Second.

=====
{++add++} {--drop--} {~~a~>b~~} {==marked==}{>>why<<}

{++

A whole paragraph.

++}

=====
| One *line*
|   Two

i. Roman
ii. Next

    A) Nested
    B) Again

#. Auto
#. More

=====
+-----+------+
| A   | B    |
+=====+======+
| 1   | two  |
|     |      |
|     | - x  |
+-----+------+

Table: Grid **caption** {#tbl:grid}

See @tbl:grid and [@tbl:grid; @fig:none].

=====
  Right     Left
-------     ------
     12     ab
      3     cd

: Simple

=====
---
numberSections: true
sectionsDepth: -1
autoEqnLabels: true
toc_levels: '1..2'
---

# One

{#sec:two}
## Two

{.unnumbered .unlisted}
## Hidden

### Three

{{TOC}}

{{TOC:2-3}}

\listoffigures

\listoftables

\listoflistings

$$
E = mc^2
$$
{#eq:e}

$$x$$

See @eq:e, @sec:two and @lst:code.

```js {.numberLines .lineAnchors #lst:code startFrom="7" caption="Example"}
const a = 1;
const b = 2;
```

=====
::: {#fig:group}

![A](a.png){#fig:a}

![B](b.png)

Group caption.

:::

See @fig:group and @fig:a.

=====
::: {.panel-tabset}

## One

First[^t].

## Two

Second.

:::

[^t]: Note in a tab.

=====
:::: {.columns}
::: {.column width="40%"}
Left
:::
::: {.column width="60%"}
Right
:::
::::

=====
Quoted "text" -- with dashes... and `code "x"`.

[Link](https://example.com){.external rel="nofollow"} and ![alt](x.png){width=50%} text.

~~~{.python #lst:p}
pass
~~~

=====
Text[^a] and[^b] and[^a].

[^a]: First, see [^b].

    More.
[^b]: Second.
[^unused]: Never used.

> [!note] Title[^a]
> 3. Third
> 4. Fourth

=====
{.numbered title="On this page"}
{{TOC}}

# First

## Inner

=====
One[^a].

> ::: {#footnotes .notes}
> :::

After^[Inline.].

[^a]: Note.

=====
% Title
% Author

## Methods *x* {#sec:methods .a}

$$x$$ {#eq:energy}

See [Methods x], [@sec:methods] and [@eq:energy]. `<b>x</b>`{=html}
=====
::: {#thm:line layout-ncol=2}

## Line {.wide}

[Plate @fig:a] and @Fig:a, by @thm:line.

![A](a.png){#fig:a width=50%}

:::

```js {filename="a.js" emphasize-lines="1"}
a
```
