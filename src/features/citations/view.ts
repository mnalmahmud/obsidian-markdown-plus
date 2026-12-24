import type { ViewFeature } from '../../view/feature';
import { citationEditor } from './editor';

export const citationsView: ViewFeature = { name: 'citations', editor: citationEditor };
