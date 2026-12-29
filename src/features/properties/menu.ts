import { Menu, Notice } from 'obsidian';
import { nativeText } from '../../view/native-ui';

const typeSection = 'action.changeType';
type NativeMenu = Menu & {
  addSections?: (sections: string[]) => void;
  setSectionSubmenu?: (section: string, options: { title: string; icon: string }) => void;
};
export function propertyMenu(row: HTMLElement) {
  const menu: NativeMenu = new Menu().setParentElement(row);
  menu.addSections?.([typeSection, 'clipboard', 'danger']);
  menu.setSectionSubmenu?.(typeSection, {
    title: nativeText('properties.optionPropertyType', 'Property type'),
    icon: 'lucide-info',
  });
  return menu;
}

export function propertyTypeItem(menu: Menu, add: Parameters<Menu['addItem']>[0]) {
  menu.addItem((item) => void add(item.setSection(typeSection)));
}

// `instanceof` fails in pop-out windows before Obsidian 1.16, and `instanceOf` is deprecated after it.
const isInput = (field: HTMLElement): field is HTMLInputElement => field.localName === 'input';

/** The selected text of a field, or all of it when nothing is selected. */
function selected(field: HTMLElement) {
  if (isInput(field)) {
    const { selectionStart: from, selectionEnd: to } = field;
    // Numbers and dates have no selection.
    if (from === null || from === to) field.select();
    return from === null || from === to ? field.value : field.value.slice(from, to!);
  }
  const selection = field.ownerDocument.getSelection();
  if (selection?.isCollapsed || !field.contains(selection?.anchorNode ?? null))
    selection?.selectAllChildren(field);
  return selection?.toString() ?? '';
}

function replaceSelected(field: HTMLElement, text: string) {
  if (!isInput(field)) {
    const range = field.ownerDocument.getSelection()?.getRangeAt(0);
    range?.deleteContents();
    range?.insertNode(field.ownerDocument.createTextNode(text));
    range?.collapse(false);
  } else if (field.selectionStart === null) field.value = text;
  else field.setRangeText(text, field.selectionStart, field.selectionEnd!, 'end');
  field.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

async function useClipboard(action: 'cut' | 'copy' | 'paste', field: HTMLElement) {
  const { clipboard } = field.ownerDocument.defaultView!.navigator,
    clipboardData = new DataTransfer();
  if (action === 'paste') clipboardData.setData('text/plain', await clipboard.readText());
  if (!field.isConnected) return;
  field.focus();
  const text = action === 'paste' ? '' : selected(field);
  // Some of Obsidian's fields, such as dates, do this on their own.
  const handled = !field.dispatchEvent(
    new ClipboardEvent(action, { clipboardData, bubbles: true, cancelable: true }),
  );
  const data = clipboardData.getData('text/plain');
  if (action !== 'paste') await clipboard.writeText(handled ? data : text);
  if (handled || action === 'copy') return;
  replaceSelected(field, action === 'cut' ? '' : data.replace(/\s*\n\s*/g, ' '));
}

export function addPropertyClipboard(menu: Menu, field: HTMLElement | null) {
  for (const [action, title, icon] of [
    ['cut', 'Cut', 'lucide-scissors'],
    ['copy', 'Copy', 'lucide-copy'],
    ['paste', 'Paste', 'lucide-clipboard-check'],
  ] as const)
    menu.addItem((item) =>
      item
        .setTitle(nativeText(`interface.menu.${action}`, title))
        .setSection('clipboard')
        .setIcon(icon)
        // The parts of a date can't be cut.
        .setDisabled(!field || (action === 'cut' && field.role === 'spinbutton'))
        .onClick(() => {
          if (!field?.isConnected) return;
          useClipboard(action, field).catch(
            () => new Notice(nativeText('interface.copy_failed', 'Unable to use your clipboard')),
          );
        }),
    );
}
