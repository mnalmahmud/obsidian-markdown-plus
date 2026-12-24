interface AttributeChange {
  before: string | null;
  applied: string;
}
interface StyleChange {
  before: string;
  priority: string;
  applied: string;
  appliedPriority: string;
}

/** Obsidian's image wrapper ignores a width attribute. */
export function sizeImage(patch: PresentationPatch, image: HTMLElement, width: string): void {
  patch.style(image, 'display', 'inline-block');
  patch.style(image, 'width', width);
  patch.style(image, 'max-width', '100%');
  patch.attribute(image, 'data-extended-markdown-image-width', '');
}

/** Restore only presentation values still owned by this render. */
export class PresentationPatch {
  cleanup(callback: () => void): void {
    this.undo.push(callback);
  }
  private undo: (() => void)[] = [];
  private attributes = new WeakMap<Element, Map<string, AttributeChange>>();
  private styles = new WeakMap<HTMLElement, Map<string, StyleChange>>();
  attribute(element: Element, name: string, value: string): void {
    const changes = this.attributes.get(element) ?? new Map<string, AttributeChange>();
    let change = changes.get(name);
    if (!change) {
      change = { before: element.getAttribute(name), applied: value };
      changes.set(name, change);
      this.attributes.set(element, changes);
      const owned = change;
      this.undo.push(() => {
        if (element.getAttribute(name) === owned.applied) {
          if (owned.before === null) element.removeAttribute(name);
          else element.setAttribute(name, owned.before);
        }
      });
    }
    change.applied = value;
    element.setAttribute(name, value);
  }
  style(element: HTMLElement, name: string, value: string): void {
    const changes = this.styles.get(element) ?? new Map<string, StyleChange>();
    let change = changes.get(name);
    if (!change) {
      const hadStyle = element.hasAttribute('style');
      change = {
        before: element.style.getPropertyValue(name),
        priority: element.style.getPropertyPriority(name),
        applied: '',
        appliedPriority: '',
      };
      changes.set(name, change);
      this.styles.set(element, changes);
      const owned = change;
      this.undo.push(() => {
        if (
          element.style.getPropertyValue(name) !== owned.applied ||
          element.style.getPropertyPriority(name) !== owned.appliedPriority
        )
          return;
        if (owned.before) element.style.setProperty(name, owned.before, owned.priority);
        else element.style.removeProperty(name);
        if (!hadStyle && !element.style.length) element.removeAttribute('style');
      });
    }
    element.style.setProperty(name, value);
    change.applied = element.style.getPropertyValue(name);
    change.appliedPriority = element.style.getPropertyPriority(name);
  }
  text(node: Text, value: string): void {
    const before = node.data;
    node.data = value;
    this.undo.push(() => {
      if (node.data === value) node.data = before;
    });
  }
  inserted(node: Node): void {
    this.undo.push(() => node.parentNode?.removeChild(node));
  }
  restore(): void {
    for (const undo of this.undo.splice(0).reverse()) undo();
  }
}
