---
title: Commands and settings
description: Every command and setting of the plugin.
---

## Commands

Open the command palette and type a command's name. You can give any of them a hotkey in **Settings → Hotkeys**.

| Command                                       | What it does                                               |
| --------------------------------------------- | ---------------------------------------------------------- |
| **Insert contents list**                      | Adds `{{TOC}}` below the current paragraph                 |
| **Rename cross-reference**                    | Renames a name in braces and all `@` references to it      |
| **Rename footnote**                           | Renames a footnote everywhere in the note                  |
| **Jump between footnote reference and text**  | Goes to the footnote's text, or back                       |
| **Renumber footnotes**                        | Gives numbered footnotes the numbers that readers see      |
| **Copy with footnotes**                       | Copies the selection with the footnotes it uses            |
| **Paste with footnotes**                      | Pastes that text and adds its footnotes to the note        |
| **Accept revision at cursor or in selection** | Applies suggested changes                                  |
| **Reject revision at cursor or in selection** | Removes suggested changes                                  |
| **Accept all revisions in note**              | Applies every suggested change                             |
| **Reject all revisions in note**              | Removes every suggested change                             |
| **Show Markdown diagnostics**                 | Shows how the plugin understood the note, and any problems |

The two **Rename** commands and the two **… with footnotes** commands are also in the menu that opens when you right-click in a note.

## Settings

These are in **Settings → Markdown Plus** and apply to all notes.

| Setting                | What it does                                                          |
| ---------------------- | --------------------------------------------------------------------- |
| **Smart punctuation**  | Shows curly quotes, long dashes and ellipses. The file doesn't change |
| **Bibliography files** | The files for all notes, one path per line                            |
| **Citation style**     | `apa`, `ieee`, `chicago`, or the path of a `.csl` file                |

If a note has a `bibliography` or `csl` Property, that note uses the Property instead.
