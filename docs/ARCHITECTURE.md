# Architecture

Obsidian owns ordinary Markdown, links, embeds, syntax highlighting and footnote identities. Extended Markdown registers tokenizers for selected grammar and transforms native nodes before compilation. Rendering preserves the original source. Only explicit commands and Properties edits write to a note.

## Document pipeline

| Code            | Responsibility                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/`     | Adapt native parsing, capture source and compiled facts, and select subtrees for block previews. No knowledge of individual features. |
| `src/document/` | Resolve canonical source ranges, numbering, references, context and presentation. Share revisions across views.                       |
| `src/view/`     | Display helpers that several features need, such as reversible page changes, navigation and hover.                                    |
| `src/features/` | One folder per feature. `syntax.ts` parses and resolves it, `view.ts` displays it and adds commands.                                  |
| `src/app/`      | The plugin itself: settings, the preview worker, and the code that runs each feature in Reading View, Live Preview and PDF export.    |

Each folder imports only from the ones above it, and features never import each other. `tests/architecture.test.ts` enforces this. To add a feature, create its folder and list it in `src/features/index.ts` for syntax and `src/features/views.ts` for display. The two lists are separate because the worker cannot load Obsidian's interface code. Their order is the order the features run in.

The compilation captures source topology before projection and records native heading, block and footnote assignments after compilation. The shared attribute resolver attaches inline and block attributes using the native tree. Forward native reference-link definitions take precedence over extension syntax. Projection groups structures such as Divs and grid tables before section fragmentation. Embeds retain source-document context and definitions, with projected offsets mapped back to their source.

`DocumentService` shares in-flight analysis and a bounded recent-revision cache across panes. The owned worker transfers source facts and the native subtrees needed for block previews. CodeMirror adapters use shared state and selection-aware decorations. Moving the cursor reveals the relevant source using the existing revision. Analysis results are matched against the originating editor revision before installation.

Fancy list indentation extends Obsidian's existing editor transaction. It reads the native Smart lists setting and uses the parsed item span to carry any continuation lines the native transaction left behind.

Reading View postprocessing owns DOM changes, asynchronous work and cleanup per rendered root. It installs a replacement only after that replacement renders successfully. A cold citation render can require recompilation after its local resources load. This path also supports native PDF export. Numbering is shared across views through the document model. Obsidian's footnote links and native semantics remain in place.

Generated links use Obsidian’s internal link handling when its resolver confirms the destination line. Reading View uses scoped anchors for duplicate headings, repeated embeds and generated destinations. Live Preview text widgets use their exact source offsets when a native destination is unavailable.

## Host integrations

| Wrapper                                       | Purpose and lifecycle                                                                                                                                                                                                       |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native parser `parse` or root `tokenizeBlock` | Discover and validate the native parsing boundary. The named-tokenizer adapter covers older builds. The descriptor adapter covers the protocol observed in 1.15.1. The owned worker uses the same adapter in its own realm. |
| `Worker.prototype.postMessage`                | Hand recognized native preview requests to the owned worker. The preview message protocol is private. Other traffic passes through. On failure, the native synchronous parser remains available.                            |
| `metadataTypeManager.getTypeInfo`             | Select the Nested widget for eligible Properties. The widget registry supplies the native value controls used by nested rows.                                                                                               |
| `MarkdownView.setEphemeralState`              | Observe native heading and line navigation to reveal tab panels. The method is public and the relevant payload behavior is verified against Obsidian builds.                                                                |
| `Workspace.openLinkText`                      | Open a link to a range of blocks, a table cell or a block inside a callout at the right line. Obsidian's metadata does not list these places. Every link that Obsidian can resolve goes to the original method unchanged.   |
| `suggestManager.getBlockSuggestions`          | Add the blocks inside callouts to Obsidian's list after `[[Note#^`. If the method is missing or fails, Obsidian's own list remains.                                                                                         |
| Core Outline view `getHeadings`               | Number native heading rows and hide trailing attributes using their cached source positions after the view updates. Search, navigation and drag handling remain owned by Outline.                                           |

Discovery instrumentation lasts for a single synchronous probe. It locates the native object without depending on minified variable names. Persistent wrappers are capability checked and restore their owned methods on unload. Editor extensions, suggestions and Markdown postprocessing use public Obsidian APIs.

A relative image's context menu enables the existing **Reset size** item. The image menu adapter checks for the disabled reset item in that one menu instance and attaches the source edit through the public MenuItem methods. The keyboard action uses CodeMirror.

Obsidian loads its math library on first use, reads each equation from its HTML and then replaces everything inside it. Reading View therefore adds equation numbers only after Obsidian marks the equation as loaded.

A few private operations use narrower lifetimes. Suggestions for property and table values move to the front of `workspace.editorSuggest.suggests`, because Obsidian's link suggestions claim everything after `[[`. Without that list, only these suggestions are missing. Named footnotes in saved notes use Obsidian’s Page Preview when its metadata matches the editor. Unsaved and inline footnotes use the plugin’s preview, which checks for native popover cleanup. Explicit footnote placement observes the compiler appending the generated footer to the current AST and moves that same element before section compilation. If placement cannot be established, Obsidian keeps the footer at the end.

## Properties, resources and storage

Document semantics and citation loading share Obsidian’s YAML reader in the app. The owned worker caches its early YAML reads by source text, and the document model still uses the frontmatter returned by native compilation.

Nested Properties reuses Obsidian’s value widgets and uses source ranges from the `yaml` document API. Scalar edits target the affected span. Collection operations can normalize formatting within the edited collection. Editor edits support undo, and writes from other views compare against the current source before applying. Ordinary Properties stay under Obsidian's control.

Citation resources and formatted CSL results are cached separately. Changes to a bibliography or style invalidate affected resource entries and refresh dependent documents. Uncached CSL formatting remains synchronous. Known note-style citations participate in native footnote numbering.

Plugin preferences in `data.json` store citation defaults and optional typography. Note language, direction and resource choices are read from author-supplied Properties. Semantic caches and diagnostics are in memory. Rendering generates temporary DOM attributes and counter styles. The plugin sends no telemetry.

## Standards and licensing

`scripts/data.py` pins Unicode and CLDR. Numeric systems verify the resolved `Intl` system and fall back to Unicode digit data. Algorithmic systems use rules generated from CLDR through the custom-rule API of `@pointnet/cldr-spellout`. `scripts/citations.json` pins the bundled CSL styles and locales. Downloaded inputs are cached under `node_modules/.cache/extended-markdown/` and generated data lives under `src/generated/`.

The project is MIT. Bundled citeproc-js uses CPAL. Section 14 and Exhibit B specify in-app attribution for distributed builds. CSL assets retain their notices. The build embeds dependency notices in the distributed bundle. [Project license](../LICENSE) · [Third-party notices](../scripts/THIRD_PARTY_NOTICES)
