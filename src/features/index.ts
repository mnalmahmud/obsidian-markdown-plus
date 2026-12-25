import type { SyntaxFeature } from '../document/feature';
import { revisions } from './revisions/syntax';
import { callouts } from './callouts/syntax';
import { containers } from './containers/syntax';
import { tables } from './tables/syntax';
import { code } from './code/syntax';
import { embeds } from './embeds/syntax';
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
  revisions,
  containers,
  tables,
  code,
  embeds,
  headings,
  references,
  contents,
  attributes,
  citations,
  blocks,
  callouts,
  lists,
  typography,
  footnotes,
];
