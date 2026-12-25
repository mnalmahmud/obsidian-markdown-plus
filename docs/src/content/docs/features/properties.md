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

## Property values in the text

```markdown
A ticket costs ![[Prices#:adult]], or ![[Prices#:reduced.student]] for students.
This is version ![[#:version]].
```

Write `#:` and a property name in an embed to show its value as part of the sentence. The text follows the property when it changes, also from another note. Leave out the note name to use the current note.

- A dot leads into a nested property, and a number picks an item: `![[Team#:members.0.name]]`.
- A list shows its items with commas between them. Dates, numbers and checkboxes show as they are stored, such as `2026-12-25` or `true`.
- A value that is a link or a web address can be clicked. Other Markdown in a value shows as written.
- A missing, empty or nested property shows **No value for** and its name.

When you rename a property, the embeds that show it change with it, in every note. It does not matter whether you rename it in the Properties panel, in the source, or in Obsidian's list of all properties. If you change the name and the value in the same moment, the embeds show **No value for**.

Hover the value and click its icon to open the note at its Properties, where you change it.

The note is linked like in any other embed, so the value counts as a backlink and still works after you rename the note. In a heading, the Outline and heading links show the embed as written. `[[Prices#:adult]]` without `!` stays an ordinary link to the note. Without this plugin, such as on Obsidian Publish, the value does not show.

## Editor completion

| Type                      | Suggestions                                      |
| ------------------------- | ------------------------------------------------ |
| `@` or `[@`               | Bibliography keys and document references        |
| `(@`                      | Named examples                                   |
| `![[Note#^table:`         | Rows and columns of that table, with the values  |
| `![[Note#:`               | Properties of that note, with their values       |
| `{.`, `{dir=` or `{lang=` | CSS classes, direction or languages already used |

Other suggestions use the current note. All of them use the native editor menu. Obsidian itself suggests footnotes after `[^`.
