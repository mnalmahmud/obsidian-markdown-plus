/** Find explicit content direction without treating the app's interface/body
 * direction as a formatting choice for the note. `auto` is inference, not an
 * explicit direction, so local structural context may supply the base direction.
 */
export function contentDirection(
  element: HTMLElement,
  root: HTMLElement,
): 'ltr' | 'rtl' | undefined {
  const doc = element.ownerDocument;
  const containers =
    'article,main,.markdown-rendered,.markdown-preview-view,.markdown-embed-content,.markdown-source-view';
  for (
    let node: HTMLElement | null = element;
    node && node !== doc.body && node !== doc.documentElement;
    node = node.parentElement
  ) {
    const dir = [
      node.dir,
      node.style.direction,
      node.matches('.markdown-preview-view.rtl') ? 'rtl' : undefined,
    ].find((value) => value === 'ltr' || value === 'rtl');
    if (
      (dir === 'ltr' || dir === 'rtl') &&
      (root.contains(node) || node.matches(containers) || node.closest(containers))
    )
      return dir;
  }
}
