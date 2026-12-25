import { Menu, Platform } from 'obsidian';
import { nativeText } from '../../view/native-ui';

const typeSection = 'action.changeType';
type ClipboardAction = 'cut' | 'copy' | 'paste';
type NativeMenu = Menu & {
  addSections?: (sections: string[]) => void;
  setSectionSubmenu?: (section: string, options: { title: string; icon: string }) => void;
};
type NativeWindow = Window & {
  electron?: {
    remote?: { getCurrentWebContents?: () => Partial<Record<ClipboardAction, () => void>> };
  };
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

export function addPropertyClipboard(menu: Menu, row: HTMLElement, field: HTMLElement | null) {
  if (!Platform.isDesktopApp) return;
  const win = row.ownerDocument.defaultView as NativeWindow | null;
  const clipboard = win?.electron?.remote?.getCurrentWebContents?.();
  if (!clipboard) return;
  for (const [action, title, icon] of [
    ['cut', 'Cut', 'lucide-scissors'],
    ['copy', 'Copy', 'lucide-copy'],
    ['paste', 'Paste', 'lucide-clipboard-check'],
  ] as const) {
    if (typeof clipboard[action] !== 'function') continue;
    menu.addItem((item) =>
      item
        .setTitle(nativeText(`interface.menu.${action}`, title))
        .setSection('clipboard')
        .setIcon(icon)
        .setDisabled(!field)
        .onClick(() => {
          if (!field?.isConnected) return;
          field.focus();
          clipboard[action]?.();
        }),
    );
  }
}
