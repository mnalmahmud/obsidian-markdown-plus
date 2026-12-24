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

## Editor completion

| Type                      | Suggestions                                      |
| ------------------------- | ------------------------------------------------ |
| `@` or `[@`               | Bibliography keys and document references        |
| `(@`                      | Named examples                                   |
| `[^`                      | Footnotes                                        |
| `{.`, `{dir=` or `{lang=` | CSS classes, direction or languages already used |

Suggestions use the current note and the native editor menu.
