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

In Live Preview, that menu also has these items when they fit the place you click:

| Item                                                       | What it does                                                                |
| ---------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Add caption**                                            | Adds a caption and a name to an image, table or code block                  |
| **Add block name**                                         | Adds only the name, also to an equation, so that you can link to its number |
| **Merge with cell above**, **Merge with cell on the left** | Joins two table cells and keeps both texts                                  |
| **Split merged cell**                                      | Takes a joined cell apart                                                   |

## Settings

These are in **Settings → Markdown Plus** and apply to all notes.

| Setting                | What it does                                                                            |
| ---------------------- | --------------------------------------------------------------------------------------- |
| **Smart punctuation**  | Shows curly quotes, long dashes, ellipses and arrows. The file doesn't change           |
| **Callout types**      | Your own [callout types](../../guide/callouts/), one per line                           |
| **Math macros**        | Your own [math commands](../../guide/equations/#define-your-own-commands), one per line |
| **Bibliography files** | The files for all notes, one path per line                                              |
| **Citation style**     | `apa`, `ieee`, `chicago`, or the path of a `.csl` file                                  |

If a note has a `bibliography` or `csl` Property, that note uses the Property instead.
