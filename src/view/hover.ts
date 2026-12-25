import { HoverPopover, type App, type HoverParent } from 'obsidian';
import { dataProperty } from '../core/hooks';

/** Native hide cancels the show timer and removes listeners; Component.unload alone does not. */
export function createHover(parent: HoverParent, target: HTMLElement) {
  const hide = dataProperty(HoverPopover.prototype, 'hide');
  if (typeof hide !== 'function') return;
  const popover = new HoverPopover(parent, target, 250);
  return { popover, close: () => void Reflect.apply(hide, popover, []) };
}

export function hasPagePreview(app: App): boolean {
  const host = app as App & {
    internalPlugins?: { getEnabledPluginById?(id: string): unknown };
  };
  return !!host.internalPlugins?.getEnabledPluginById?.('page-preview');
}
