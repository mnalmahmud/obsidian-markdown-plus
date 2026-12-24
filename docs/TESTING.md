# Testing and releases

Use Node 24+, pnpm 12+ and Python 3. For parser tests, point `OBSIDIAN_ASAR` at `resources/obsidian.asar` from an Obsidian installer.

```sh
OBSIDIAN_ASAR=/path/to/obsidian.asar pnpm check
OBSIDIAN_ASAR=/path/to/obsidian.asar pnpm test:spec
```

`pnpm check` checks formatting and types, builds the plugin and runs the automated suite. `test:spec` runs the Markdown syntax cases, including attribute comparisons against recorded kramdown 2.5.2 output. The automated suite runs without launching Obsidian.

To see what a change does to rendered notes, compare the working tree with an earlier commit. The script renders the test vault, the documented examples and 400 shuffled mixes, then lists every note whose output changed. Skip syntax you changed on purpose with `--ignore=<regular expression>`.

```sh
OBSIDIAN_ASAR=/path/to/obsidian.asar node tests/compare.mjs HEAD
```

## Native Obsidian

```sh
pnpm test:host /path/to/obsidian --pdf --fonts
```

Use a desktop display server, or run under `dbus-run-session` and `xvfb-run` as CI does. The runner creates an isolated vault and profile from the notes in `tests/vault/`. It checks Reading View, Live Preview, editor changes, navigation and byte-for-byte preservation of the input files. Keep the BOM and CRLF line endings in `boundaries.md`. Set `EXTENDED_MARKDOWN_TEST_ONLY` to a pattern to run only the view tests whose name matches.

`--pdf` runs native export and requires Poppler for text, navigation, styling and pagination checks. `--fonts` adds the pinned test font for CJK markers. Reports and PDFs go to `build/host/`. The report identifies the Obsidian version, runtime and bundle checksum. Desktop runs on 1.9.10, 1.15.1 and 1.16.2 have passed. Android, iOS, physical input methods and screen readers require separate verification.

## Reference comparison

Install the Pandoc version pinned in `tests/pandoc.json`.

```sh
OBSIDIAN_ASAR=/path/to/obsidian.asar PANDOC=/path/to/pandoc pnpm test:conformance
```

This compares selected syntax and CSL output with Pandoc. Cases compare semantic results and allow deliberate Obsidian adaptations. [Feature guide](src/content/docs/index.md)

## Profiling

```sh
OBSIDIAN_ASAR=/path/to/obsidian.asar pnpm profile
```

The profile measures native parsing, worker analysis, local structured-clone transfer and uncached citation formatting. Heap measurements estimate retained memory per cloned payload on Node V8. Editor paint and total Obsidian memory are outside that measurement.

Reports and CPU profiles go to `build/profile/`. Set `PROFILE_OUTPUT` to keep separate runs, `PROFILE_PART=parser` to skip citation formatting, or `PROFILE_WORKER` to use the extracted worker from a packaged bundle.

## Release

CI tests the manifest minimum and the latest public Obsidian release using the official Linux installers. The latest job also runs the pinned Pandoc comparison and packages the tested build.

`pnpm release` stages `main.js`, `manifest.json` and `styles.css` under `build/releases/<version>/`. The GitHub release tag must match the manifest version, such as `0.1.0`. The release workflow checks the staged files and the minimum-version native report before attesting and publishing those three attachments. [Obsidian submission guide](https://docs.obsidian.md/Plugins/Releasing/Submit%20your%20plugin)

`scripts/` holds the build and release source. `build/` holds generated test bundles, reports, PDFs, profiles and staged releases. Run `pnpm clean` to remove that directory.

## Documentation site

```sh
pnpm --dir docs install --frozen-lockfile
pnpm --dir docs dev
pnpm --dir docs build
```

Starlight builds the Markdown under `docs/src/content/docs/` into `docs/dist/`. To preview that build, run `pnpm --dir docs preview`.

In GitHub, select **Settings → Pages → Source → GitHub Actions**. The documentation workflow builds pull requests and deploys from the repository's default branch. GitHub Pages supplies the deployment origin and base path.
