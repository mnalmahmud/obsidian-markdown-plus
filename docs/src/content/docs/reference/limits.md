---
title: Limits and problems
description: What doesn’t work, and what to check when something looks wrong.
---

## Something looks wrong

| Problem                               | What to check                                                                                                   |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| The braces or colons show as text     | The syntax has a mistake, or a name isn't allowed. Check quotes and closing colons                              |
| Options above a block do nothing      | There must be no blank line between them and the block                                                          |
| `[@key]` shows as text                | The key isn't in the bibliography file, or the file's path is wrong. Start the path from the vault's top folder |
| A reference shows as text             | Its target doesn't exist, or two targets have the same name                                                     |
| **No value for …** in a sentence      | The Property, row or column was renamed outside Obsidian, or it's empty                                         |
| Numbers start at 1 in a later chapter | The link in `continues` leads to no note, or two notes continue each other                                      |
| A numeral shows as a box              | The font doesn't have that character                                                                            |

The command **Show Markdown diagnostics** lists the problems it found in the current note.

## Known limits

- **Headings:** `{#sec:methods}` at the end of a heading is part of its name for Obsidian. It's hidden in the note and the Outline, but Obsidian's search and heading links show it. Put it on the line above to avoid this.
- **Equations:** when an equation has several lines, put its attributes on the line after the closing `$$`.
- **Names:** use a hyphen in a block ID, `^fig-flow`, and a colon in an attribute, `{#fig:flow}`. Obsidian allows no colon in a block ID.
- **Table values:** a value can't follow its table when you change the table outside Obsidian, or add, remove or move rows and columns in the same moment as you rename one.
- **Roman numerals in lists:** a list can't start above 39, so that words such as “MD.” stay text.
- **Outline:** it also lists a heading that names a theorem.

## Other apps

Your notes stay normal Markdown files, but other apps don't know all of this syntax and show parts of it as text. This includes Obsidian Publish.

## Phones and tablets

The plugin can be installed on Android and iOS, but it has only been tested on desktop.
