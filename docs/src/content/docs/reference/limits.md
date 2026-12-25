---
title: Limits and problems
description: What to check when something looks wrong, and what the plugin can’t do.
---

## Something looks wrong

First run the command **Show Markdown diagnostics** in the note. It lists the problems it finds. This table explains the most common ones.

| Problem                               | What to check                                                                                                   |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| The braces or colons show as text     | The syntax has a mistake, or a name isn't allowed. Check quotes and closing colons                              |
| Options above a block do nothing      | There must be no blank line between them and the block                                                          |
| `[@key]` shows as text                | The key isn't in the bibliography file, or the file's path is wrong. Start the path from the vault's top folder |
| A reference shows as text             | Its name doesn't exist in the note, or two things have it                                                       |
| **No value for …** in a sentence      | The Property, row or column was renamed outside Obsidian, or it's empty                                         |
| Numbers start at 1 in a later chapter | The link in `continues` leads to no note, or two notes continue each other                                      |
| A numeral shows as a box              | The font doesn't have that character                                                                            |

Still stuck? [Report it on GitHub](https://github.com/mnalmahmud/obsidian-markdown-plus/issues), with the text that looks wrong and your Obsidian version.

## Known limits

- **Headings:** Obsidian's search and heading links show `{#sec:methods}` when it's at the end of a heading. Put it on the line above to avoid this.
- **Equations:** if an equation has several lines, write its name or options on the line after the closing `$$`.
- **Names:** a block ID has a hyphen, `^fig-flow`, and a name in braces has a colon, `{#fig:flow}`. Obsidian doesn't allow a colon in a block ID.
- **Table totals:** `=sum` works in normal tables, not in grid tables, and reads the digits 0 to 9 only.
- **Merging by right-click:** the items are missing when a row has more or fewer cells than the header, or a `|` inside code.
- **Math macros:** a command that you remove from the settings works until you restart Obsidian.
- **Table values:** a value loses its row or column if you rename that outside Obsidian, or rename it while you also add, remove or move rows or columns.
- **Roman numerals in lists:** a list can't start above 39, so that words such as “MD.” stay text.
- **Outline:** if a theorem's title is a heading, the Outline lists it too.

## Other apps

Your notes stay normal Markdown files. Other apps, and Obsidian Publish, don't know all of this syntax and show parts of it as text.

## Phones and tablets

You can install the plugin on Android and iOS, but it has only been tested on desktop.
