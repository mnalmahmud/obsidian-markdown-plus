---
title: Properties and completion
---

## Nested Properties

```yaml
---
author:
  name: Alice
  contacts:
    - kind: email
      value: alice@example.org
---
```

In Live Preview, use **Add property**, enter a name, then open the adjacent type icon and choose **Property type → Nested**. Use **Add property** to start an object or **Add item** to start a list. Use the chevrons to expand collections. Add or rename a property by typing its name inline. Use its type icon to choose a different value control or remove the property. A type change takes effect in YAML when you enter a value. If the panel is hidden, set **Settings → Editor → Properties in document → Visible**.

Nested **Add property** suggests property names from the vault. Choose a suggestion or press **Shift+Enter** to use the name you typed while the suggestions are open.

Use **Up**, **Down**, **Tab**, or **Shift+Tab** to navigate through expanded nested rows. **Left** focuses the name, **Right** focuses the value or disclosure button, and **Escape** returns to the row. [Obsidian Properties hotkeys](https://obsidian.md/help/properties#hotkeys)

The nested rows use Obsidian’s own controls for text, numbers, checkboxes, dates, date and time, and lists of text. Scalar edits preserve the surrounding YAML. Collection edits can normalize formatting inside the edited collection. [Obsidian Properties](https://help.obsidian.md/properties)

## Properties in prose

```md
---
edition: 2
title: Research notes
---

This is [%title], edition [%edition].
```

Extended Markdown reads MultiMarkdown-style variables from Obsidian's YAML Properties. An exact key wins. Otherwise, lookup ignores case and spaces. Strings, numbers and booleans appear as plain text, and null appears empty. Missing, ambiguous and structured values remain literal with a diagnostic.

Substitutions work in prose, headings and table cells. Native heading names and Outline labels retain the source syntax. Generated TOC labels use the displayed value. [MultiMarkdown metadata variables](https://fletcher.github.io/MultiMarkdown-6/syntax/index.html#metadatavariables)

## Editor completion

| Type                            | Suggestions                                                       |
| ------------------------------- | ----------------------------------------------------------------- |
| `@` or `[@`                     | Bibliography keys and document references                         |
| `[?`                            | Glossary terms                                                    |
| `(@`                            | Named examples                                                    |
| `[%`                            | Scalar Properties                                                 |
| `{.`, `{dir=`, `{lang=` or `{:` | CSS classes, direction, existing languages or reusable attributes |

Suggestions use the current note and the native editor menu.
