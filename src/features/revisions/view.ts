import type { ViewFeature } from '../../view/feature';
import { revisionEdits } from './editing';

export const revisionsView: ViewFeature = {
  name: 'revisions',
  load: (host) => {
    for (const action of ['accept', 'reject'] as const)
      for (const all of [false, true])
        host.addCommand({
          id: `${action}-${all ? 'all-revisions' : 'revision'}`,
          name: `${action === 'accept' ? 'Accept' : 'Reject'} ${all ? 'all revisions in note' : 'revision at cursor or in selection'}`,
          editorCheckCallback: (checking, editor) => {
            if (!host.ready) return false;
            const source = editor.getValue();
            const edits = revisionEdits(
              source,
              host.analyze(source).markup,
              action,
              all ? 0 : editor.posToOffset(editor.getCursor('from')),
              all ? source.length : editor.posToOffset(editor.getCursor('to')),
            );
            if (!edits.length) return false;
            if (!checking)
              editor.transaction({
                changes: edits.map((edit) => ({
                  from: editor.offsetToPos(edit.from),
                  to: editor.offsetToPos(edit.to),
                  text: edit.insert,
                })),
              });
            return true;
          },
        });
  },
};
