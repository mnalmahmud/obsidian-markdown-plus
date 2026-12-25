import { editorLivePreviewField, setIcon } from 'obsidian';
import type { EditorState, Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import type { DocumentModel } from '../../core/types';
import { editorAnalysis, selected } from '../../view/analysis';
import type { FeatureHost, ViewFeature } from '../../view/feature';
import { calloutColor, calloutTypes } from './types';

const listCallout = 'markdown-plus-list-callout';

/** The CSS variables that Obsidian reads for the callout type, from the plugin's settings. */
function ownType(host: FeatureHost, type: string): Record<string, string> {
  const own = calloutTypes(host.settings.callouts).find(({ name }) => name === type);
  const triple = /^\s*\d+\s*,/.test(activeDocument.body.getCssPropertyValue('--callout-default'));
  return {
    ...(own?.color && { '--callout-color': calloutColor(own.color, triple) }),
    ...(own?.icon && { '--callout-icon': own.icon }),
  };
}

class CalloutIcon extends WidgetType {
  constructor(
    readonly type: string,
    readonly icon?: string,
  ) {
    super();
  }
  eq(other: CalloutIcon) {
    return this.type === other.type && this.icon === other.icon;
  }
  toDOM() {
    const root = createSpan('callout-icon');
    if (this.icon) setIcon(root, this.icon);
    // The style sheet knows the icon once the line is on the page.
    else root.onNodeInserted(() => setIcon(root, root.getCssPropertyValue('--callout-icon')), true);
    return root;
  }
  ignoreEvent() {
    return false;
  }
}

function calloutLines(state: EditorState, host: FeatureHost, document?: DocumentModel) {
  const output: Range<Decoration>[] = [];
  for (const { feature, attributes, from, to, hidden } of document?.markup ?? []) {
    if (feature !== 'callouts') continue;
    const type = attributes.callout,
      own = ownType(host, type),
      style = Object.entries(own)
        .map(([name, value]) => `${name}:${value}`)
        .join(';');
    const first = state.doc.lineAt(from),
      last = state.doc.lineAt(to).number;
    for (let line = first.number; line <= last; line++)
      output.push(
        Decoration.line({
          attributes: { class: `callout ${listCallout}`, 'data-callout': type, style },
        }).range(state.doc.line(line).from),
      );
    if (!selected(state, first))
      output.push(
        Decoration.widget({ widget: new CalloutIcon(type, own['--callout-icon']) }).range(
          hidden[0].from,
        ),
      );
  }
  return Decoration.set(output, true);
}

export const calloutsView: ViewFeature = {
  name: 'callouts',
  load: (host) =>
    // Before Obsidian adds the icons.
    host.registerMarkdownPostProcessor((root) => {
      // Here, because the parser replaces the classes of a task.
      for (const item of root.findAll('li[data-callout]')) item.addClass('callout', listCallout);
      for (const callout of root.findAll('.callout'))
        for (const [name, value] of Object.entries(
          ownType(host, callout.getAttribute('data-callout') ?? ''),
        ))
          callout.style.setProperty(name, value);
    }, -1),
  editor(host) {
    const analysis = editorAnalysis(host);
    return [
      analysis.extension,
      EditorView.decorations.compute(
        [analysis.field, editorLivePreviewField, 'selection'],
        (state) =>
          calloutLines(
            state,
            host,
            state.field(editorLivePreviewField, false)
              ? state.field(analysis.field).document
              : undefined,
          ),
      ),
    ];
  },
};
