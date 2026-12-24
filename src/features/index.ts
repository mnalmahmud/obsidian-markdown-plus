import type { SyntaxFeature } from '../document/feature';
import { rawFormats } from './raw/syntax';
import { titleBlocks } from './title-block/syntax';
import { revisions } from './revisions/syntax';
import { containers } from './containers/syntax';
import { tables } from './tables/syntax';
import { code } from './code/syntax';
import { headings } from './headings/syntax';
import { references } from './references/syntax';
import { contents } from './contents/syntax';
import { attributes } from './attributes/syntax';
import { citations } from './citations/syntax';
import { blocks } from './blocks/syntax';
import { lists } from './lists/syntax';
import { typography } from './typography/syntax';
import { footnotes } from './footnotes/syntax';

/**
 * Every feature that adds syntax. The order matters: a feature can use what an earlier one did
 * in the same step. For example, references use heading numbers, and the contents list uses
 * figure numbers.
 */
export const syntaxFeatures: readonly SyntaxFeature[] = [
  titleBlocks,
  rawFormats,
  revisions,
  containers,
  tables,
  code,
  headings,
  references,
  contents,
  attributes,
  citations,
  blocks,
  lists,
  typography,
  footnotes,
];
