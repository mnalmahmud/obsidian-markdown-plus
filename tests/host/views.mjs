import {
  readingNumbering,
  checkNumbering,
  liveNumbering,
  checkLiveNumbering,
  checkNativeFootnoteHover,
  boundaries,
  checkBoundaries,
  continuedNumbering,
  outlineNumbers,
} from './views/numbering.mjs';
import { copyFootnotes, marginNotes } from './views/footnotes.mjs';
import { embeds, checkEmbeds, inlineEmbeds, blockRanges, calloutRanges } from './views/embeds.mjs';
import { propertyValues, propertyRenames, tableValues, nestedValues } from './views/values.mjs';
import {
  liveReferences,
  blockFigures,
  nativeCaptions,
  pandocForms,
  checkPandocForms,
} from './views/references.mjs';
import {
  syntax,
  checkSyntax,
  attributes,
  checkAttributes,
  layouts,
  checkLayouts,
  fancyListEditing,
  mergedCells,
  codeNotes,
  commands,
  checkCommands,
} from './views/syntax.mjs';
import {
  citations,
  checkCitations,
  citedSnippet,
  checkCitedSnippet,
  completeCitation,
  repeatedSource,
} from './views/citations.mjs';
import { properties, checkProperties } from './views/properties.mjs';
import { callouts, codeForms, menuItems, textForms, tableCells } from './views/writing.mjs';
import { settings } from './views/settings.mjs';
import { stoppedWorker } from './views/worker.mjs';

/** Every view check, in the order they run. The functions run inside Obsidian. */
export const viewCases = [
  ['Reading View numbering and footnote navigation', readingNumbering, checkNumbering],
  [
    'Live Preview source reveal, renumbering, undo and footnote previews',
    async (client) => {
      const result = await client.run(liveNumbering);
      checkLiveNumbering(result);
      await checkNativeFootnoteHover(client);
      return result;
    },
  ],
  ['BOM, CRLF and literal brackets in footnote definitions', boundaries, checkBoundaries],
  ['Section and block embeds across panes', embeds, checkEmbeds],
  ['Markdown Plus alongside native links and embeds', syntax, checkSyntax],
  ['Live Preview cross-references follow native destinations', liveReferences],
  ['Live Preview attribute edits', attributes, checkAttributes],
  ['Smart list commands keep fancy-list items intact', fancyListEditing],
  ['Obsidian block IDs number figures and their links', blockFigures],
  ['Embeds inside a sentence continue the sentence', inlineEmbeds],
  ['Property values show in the text and follow the Properties', propertyValues],
  ['An embed can show a range of blocks', blockRanges],
  ['A range can start or end inside a callout', calloutRanges],
  ['A stopped worker fails one note only', stoppedWorker],
  ['A source in two bibliographies is cited from the first', repeatedSource],
  ['Notes on code lines show beside the code and stay out of copies', codeNotes],
  ['Property embeds follow a renamed property', propertyRenames],
  ['Table values show values of other tables', nestedValues],
  ['Numbering continues from the previous note', continuedNumbering],
  ['Table cells merge, and come apart while the table is edited', mergedCells],
  // Leaves a table cell by script, so scripts cannot enter the next one with the cursor.
  ['Table values show in the text and follow renamed rows and columns', tableValues],
  ['Margin notes stand beside their text, or stay at the end', marginNotes],
  ['Captions retain native table, image and code controls', nativeCaptions],
  ['Footnote clipboard and rename preserve definitions and resolve collisions', copyFootnotes],
  ['Pandoc headings, equations and links work in both views', pandocForms, checkPandocForms],
  ['Contents and footnote commands edit the note', commands, checkCommands],
  ['Code names, grids, theorems and image widths work in both views', layouts, checkLayouts],
  ['Nested Properties editing preserves YAML', properties, checkProperties],
  ['Chicago citations share Obsidian’s footnote sequence', citations, checkCitations],
  ['A short text in a cited note does not become the whole note', citedSnippet, checkCitedSnippet],
  ['Native suggestions insert citation IDs', completeCitation],
  ['Own callout types and list callouts look like callouts in both views', callouts],
  ['Table totals, colors and widths show in both views and follow edits', tableCells],
  ['Code folds, marks words and has colors in a sentence', codeForms],
  ['Colors, spoilers, arrows, emoji, readings and math macros show in both views', textForms],
  ['The right-click menu merges cells and adds captions and names', menuItems],
  ['Changes on the settings page are stored', settings],
  ['Native Outline displays the note’s section numbers', outlineNumbers],
].map(([name, probe, verify]) => ({
  name,
  run: verify
    ? async (client) => {
        const value = await client.run(probe);
        verify(value);
        return value;
      }
    : probe,
}));
