import type { PresentationPatch } from './patch';

export interface NavigationRequest {
  line?: number;
  subpath?: string;
  path?: string;
}

/** One plugin-owned coordinator; native adapters publish, rendered roots subscribe. */
export class ViewNavigation {
  available = false;
  private pending = new WeakMap<HTMLElement, NavigationRequest>();
  private subscribers = new Set<{
    root: HTMLElement;
    receive: (request: NavigationRequest) => void;
    observer?: IntersectionObserver;
  }>();

  notify(owner: HTMLElement, request: NavigationRequest) {
    if (!this.available) return;
    this.pending.set(owner, request);
    for (const entry of this.subscribers) if (owner.contains(entry.root)) entry.receive(request);
  }

  watch(root: HTMLElement, receive: (request: NavigationRequest) => void): () => void {
    if (!this.available) return () => {};
    const entry: { root: HTMLElement; receive: typeof receive; observer?: IntersectionObserver } = {
      root,
      receive,
    };
    this.subscribers.add(entry);
    const pending = () => {
      if (!this.subscribers.has(entry)) return;
      let owner: HTMLElement | null = root;
      while (owner && !this.pending.has(owner)) owner = owner.parentElement;
      const request = owner && this.pending.get(owner);
      if (request) receive(request);
    };
    if (root.isConnected) pending();
    else {
      const Observer = root.ownerDocument.defaultView?.IntersectionObserver;
      if (Observer) {
        entry.observer = new Observer(() => {
          if (root.isConnected) {
            pending();
            entry.observer?.disconnect();
          }
        });
        entry.observer.observe(root);
      }
    }
    return () => {
      entry.observer?.disconnect();
      this.subscribers.delete(entry);
    };
  }

  dispose() {
    this.available = false;
    for (const entry of this.subscribers) entry.observer?.disconnect();
    this.subscribers.clear();
    this.pending = new WeakMap();
  }
}

export const revealEvent = 'extended-markdown-reveal';
/** Structural containers reveal their target before ordinary native DOM scrolling. */
function revealTarget(target: HTMLElement) {
  const Event = target.ownerDocument.defaultView!.Event;
  target.dispatchEvent(new Event(revealEvent, { bubbles: true }));
  target.scrollIntoView({ block: 'center' });
}

export function generatedLinks(
  root: HTMLElement,
  patch: PresentationPatch,
  navigate?: (offset: number) => boolean,
  nativeLink?: (offset: number, event: MouseEvent) => boolean,
) {
  return (link: HTMLElement, id: string, offset?: number) => {
    patch.attribute(link, 'href', '#' + encodeURIComponent(id));
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || (event.button !== 0 && event.button !== 1)) return;
      if (offset !== undefined && nativeLink?.(offset, event)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.button !== 0) return;
      const embed = root.closest('.internal-embed');
      const scope = embed ?? root.closest('.markdown-preview-view,.print') ?? root;
      const inScope = (node: HTMLElement) =>
        scope.contains(node) && node.closest('.internal-embed') === embed;
      const byId = root.ownerDocument.getElementById(id);
      const target =
        byId && inScope(byId)
          ? byId
          : [...scope.querySelectorAll<HTMLElement>('[id]')].find(
              (node) => node.id === id && inScope(node),
            );
      if (target) revealTarget(target);
      else if (offset === undefined || !navigate?.(offset)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    link.addEventListener('click', click);
    if (nativeLink) link.addEventListener('auxclick', click);
    patch.cleanup(() => {
      link.removeEventListener('click', click);
      if (nativeLink) link.removeEventListener('auxclick', click);
    });
  };
}

export type BindGeneratedLink = ReturnType<typeof generatedLinks>;

const scopes = new WeakMap<Element, number>();
let nextScope = 0;
/** Sections share a scope; repeated embeds and panes receive separate generated identities. */
export function navigationScope(root: HTMLElement, documentId: string): string {
  const scope =
    root.closest('.internal-embed,.markdown-preview-view,.markdown-source-view,.print') ?? root;
  if (!scopes.has(scope)) scopes.set(scope, ++nextScope);
  return documentId + '-' + scopes.get(scope);
}

/** The matching elements of this note, without those of a note that is embedded in it. */
export function ownElements(root: HTMLElement, selector: string): HTMLElement[] {
  const embed = root.closest('.internal-embed');
  return [
    ...(root.matches(selector) ? [root] : []),
    ...root.querySelectorAll<HTMLElement>(selector),
  ].filter((node) => node.closest('.internal-embed') === embed);
}
