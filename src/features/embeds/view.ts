import type { FeatureHost, ViewFeature } from '../../view/feature';
import { followProperties, followRenames } from './renames';
import { suggestValues } from './suggest';
import { Tables } from './tables';
import { editorValues, readingValues } from './values';

const shared = new WeakMap<FeatureHost, Tables>();
function tables(host: FeatureHost): Tables {
  let value = shared.get(host);
  if (!value) shared.set(host, (value = host.addChild(new Tables(host))));
  return value;
}

/** These can't continue a sentence. */
const blocks =
    'ul, ol, table, pre:not(.frontmatter), blockquote, img, .math-block, .callout, .internal-embed, p ~ p',
  mark = 'data-markdown-plus-block-embed';
/** An embed inside a sentence shows as text unless it holds a block. */
function markBlocks(host: FeatureHost) {
  host.registerMarkdownPostProcessor((root) => {
    const update = () => {
      const embed = root.closest('.internal-embed');
      embed?.toggleAttribute(mark, !!embed.querySelector(blocks));
    };
    // Obsidian adds the content right after this, and the plugin's own rendering replaces it later.
    queueMicrotask(update);
    activeWindow.requestAnimationFrame(update);
  });
}

export const embedsView: ViewFeature = {
  name: 'embeds',
  editor: (host) => [editorValues(host, tables(host)), followRenames(host, tables(host))],
  load: (host) => {
    markBlocks(host);
    readingValues(host, tables(host));
    suggestValues(host, tables(host));
    followProperties(host);
  },
};
