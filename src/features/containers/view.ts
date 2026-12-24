import { revealEvent, type ViewNavigation, type NavigationRequest } from '../../view/navigation';
import type { PresentationPatch } from '../../view/patch';
import type { ViewFeature } from '../../view/feature';
/** Per-render DOM ownership also covers native-subtree Live Preview widgets. */
function presentLayouts(
  root: HTMLElement,
  patch: PresentationPatch,
  scope: string,
  sourcePath?: string,
  navigation?: ViewNavigation,
) {
  const embed = root.closest('.internal-embed');
  const owned = (selector: string) =>
    [
      ...(root.matches(selector) ? [root] : []),
      ...root.querySelectorAll<HTMLElement>(selector),
    ].filter((n) => n.closest('.internal-embed') === embed);
  for (const column of owned('.columns > .column[width]')) {
    const width = column.getAttribute('width')!;
    patch.style(column, 'flex-basis', width.endsWith('%') ? '0px' : width);
    if (width.endsWith('%')) patch.style(column, 'flex-grow', String(parseFloat(width)));
  }
  for (const grid of owned('[layout-ncol]'))
    patch.style(
      grid,
      'grid-template-columns',
      `repeat(${grid.getAttribute('layout-ncol')}, minmax(0, 1fr))`,
    );
  if (!navigation?.available) return;
  for (const [index, container] of owned('.panel-tabset').entries()) {
    const panels = [...container.children].filter((n): n is HTMLElement =>
      n.classList.contains('extended-markdown-tab-panel'),
    );
    if (!panels.length || container.querySelector(':scope > .extended-markdown-tab-list')) continue;
    const nav = container.ownerDocument.createElement('div');
    nav.className = 'extended-markdown-tab-list';
    nav.setAttribute('role', 'tablist');
    nav.setAttribute('aria-label', container.getAttribute('title') || 'Sections');
    const tabs = panels.map((panel, i) => {
      const tab = nav.ownerDocument.createElement('button');
      const id = `extended-markdown-tab-${encodeURIComponent(scope)}-${index}-${i}`;
      tab.type = 'button';
      tab.id = id;
      tab.textContent = panel.dataset.extendedMarkdownTabTitle ?? '';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', id + '-panel');
      patch.attribute(panel, 'id', id + '-panel');
      patch.attribute(panel, 'role', 'tabpanel');
      patch.attribute(panel, 'aria-labelledby', id);
      patch.attribute(panel, 'tabindex', '0');
      nav.append(tab);
      return tab;
    });
    const select = (at: number, focus = false) => {
      tabs.forEach((tab, i) => {
        tab.setAttribute('aria-selected', String(i === at));
        tab.tabIndex = i === at ? 0 : -1;
        patch.attribute(panels[i], 'data-extended-markdown-tab-active', String(i === at));
      });
      if (focus) tabs[at].focus();
    };
    nav.addEventListener('click', (event) => {
      const i = tabs.indexOf((event.target as Element).closest('button')!);
      if (i >= 0) {
        event.stopPropagation();
        select(i);
      }
    });
    nav.addEventListener('keydown', (event) => {
      const i = tabs.indexOf(event.target as HTMLButtonElement);
      if (i < 0) return;
      const rtl = nav.ownerDocument.defaultView?.getComputedStyle(nav).direction === 'rtl';
      let next: number;
      if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft')
        next = (i + ((event.key === 'ArrowRight') !== rtl ? 1 : -1) + tabs.length) % tabs.length;
      else return;
      event.preventDefault();
      event.stopPropagation();
      select(next, true);
    });
    const reveal = (event: Event) => {
      const at = panels.findIndex((panel) => panel.contains(event.target as Node));
      if (at >= 0) select(at);
    };
    container.addEventListener(revealEvent, reveal);
    container.addEventListener('focusin', reveal);
    patch.cleanup(() => {
      container.removeEventListener(revealEvent, reveal);
      container.removeEventListener('focusin', reveal);
    });
    const apply = (request: NavigationRequest) => {
      if (
        container.closest('.internal-embed') ||
        (sourcePath && request.path && sourcePath !== request.path)
      )
        return;
      let title = request.subpath?.replace(/^#/, '');
      if (title)
        try {
          title = decodeURIComponent(title);
        } catch {
          /* Native literal subpath. */
        }
      const at = panels.findIndex(
        (panel) =>
          (typeof request.line === 'number' &&
            request.line >= Number(panel.dataset.extendedMarkdownTabFrom) &&
            request.line < Number(panel.dataset.extendedMarkdownTabTo)) ||
          (!!title &&
            [...panel.querySelectorAll<HTMLElement>('[data-heading]')].some(
              (heading) => heading.dataset.heading === title,
            )),
      );
      if (at >= 0) select(at);
    };
    container.insertBefore(nav, panels[0]);
    patch.inserted(nav);
    select(0);
    patch.cleanup(navigation.watch(container, apply));
  }
}

export const containersView: ViewFeature = {
  name: 'containers',
  present: ({ root, patch, scope, sourcePath, navigation }) =>
    presentLayouts(root, patch, scope, sourcePath, navigation),
};
