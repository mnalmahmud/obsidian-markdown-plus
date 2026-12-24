import { Menu, type MenuItem } from 'obsidian';

/** The image menu has a disabled reset item when its widget sees no pixel width. */
export function enableImageReset(event: MouseEvent, reset: () => boolean) {
  if (!event.defaultPrevented) return;
  const menu = Menu.forEvent(event) as Menu & {
    items?: (MenuItem & { section?: string; disabled?: boolean; iconEl?: HTMLElement })[];
  };
  if (!Array.isArray(menu.items)) return;
  const item = menu.items.find(
    (item) =>
      item.section === 'image' && item.disabled && item.iconEl?.querySelector('.lucide-rotate-ccw'),
  );
  if (typeof item?.setDisabled === 'function' && typeof item.onClick === 'function')
    item.setDisabled(false).onClick(reset);
}
