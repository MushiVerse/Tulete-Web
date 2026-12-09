/**
 * Protects React's DOM reconciliation against Google Translate DOM mutations.
 *
 * When Google Translate translates a page, it wraps or replaces React-owned `#text`
 * nodes with `<font><font>translated</font></font>` elements. Without this patch:
 * 1. `removeChild` / `insertBefore` / `replaceChild` throw `NotFoundError`, aborting
 *    React commits and freezing state updates (e.g. toggling options or updating
 *    quantities in Cart).
 * 2. Detached `#text` nodes updated via `nodeValue = ...` never update visibly on screen.
 */
export function installGoogleTranslateDomPatch(): void {
  if (typeof window === 'undefined' || typeof Node !== 'function' || !Node.prototype) {
    return;
  }

  const w = window as unknown as { __tuleteGtDomPatchInstalled?: boolean };
  if (w.__tuleteGtDomPatchInstalled) return;
  w.__tuleteGtDomPatchInstalled = true;

  // Map original React `#text` nodes to the `<font>` wrapper Google Translate inserted
  const fontWrapperByTextNode = new WeakMap<Node, Node>();

  const originalRemoveChild = Node.prototype.removeChild;
  const originalInsertBefore = Node.prototype.insertBefore;
  const originalReplaceChild = Node.prototype.replaceChild;

  const isGoogleFontNode = (node: Node | null): boolean =>
    Boolean(node && node.nodeName === 'FONT');

  /**
   * Resolves a React child/reference node to its actual direct child under `parent`,
   * walking out of Google Translate `<font>` wrappers if present.
   */
  const findDirectChildUnder = (parent: Node, node: Node | null): Node | null => {
    if (!node) return null;
    if (node.parentNode === parent) return node;

    // Case 1: `node` was moved inside `<font>` or `<font><font>` under `parent`
    let curr: Node | null = node;
    while (curr && curr.parentNode && curr.parentNode !== parent && isGoogleFontNode(curr.parentNode)) {
      curr = curr.parentNode;
    }
    if (curr && curr.parentNode === parent) {
      return curr;
    }

    // Case 2: `node` was detached and replaced by a tracked `<font>` wrapper under `parent`
    const trackedFont = fontWrapperByTextNode.get(node);
    if (trackedFont) {
      let fontCurr: Node | null = trackedFont;
      while (fontCurr && fontCurr.parentNode && fontCurr.parentNode !== parent && isGoogleFontNode(fontCurr.parentNode)) {
        fontCurr = fontCurr.parentNode;
      }
      if (fontCurr && fontCurr.parentNode === parent) {
        return fontCurr;
      }
    }

    return null;
  };

  Node.prototype.insertBefore = function <T extends Node>(newNode: T, referenceNode: Node | null): T {
    if (
      isGoogleFontNode(newNode) &&
      referenceNode &&
      referenceNode.nodeType === Node.TEXT_NODE
    ) {
      fontWrapperByTextNode.set(referenceNode, newNode);
    }

    if (referenceNode && referenceNode.parentNode !== this) {
      const resolvedRef = findDirectChildUnder(this, referenceNode);
      return originalInsertBefore.call(this, newNode, resolvedRef) as T;
    }
    return originalInsertBefore.call(this, newNode, referenceNode) as T;
  };

  Node.prototype.replaceChild = function <T extends Node>(newChild: Node, oldChild: T): T {
    if (isGoogleFontNode(newChild) && oldChild && oldChild.nodeType === Node.TEXT_NODE) {
      fontWrapperByTextNode.set(oldChild, newChild);
    }

    if (oldChild && oldChild.parentNode !== this) {
      const resolvedOld = findDirectChildUnder(this, oldChild);
      if (resolvedOld) {
        return originalReplaceChild.call(this, newChild, resolvedOld) as T;
      }
      originalInsertBefore.call(this, newChild, null);
      return oldChild;
    }
    return originalReplaceChild.call(this, newChild, oldChild) as T;
  };

  Node.prototype.removeChild = function <T extends Node>(child: T): T {
    if (child && child.parentNode !== this) {
      const resolvedChild = findDirectChildUnder(this, child);
      if (resolvedChild) {
        return originalRemoveChild.call(this, resolvedChild) as T;
      }
      return child;
    }
    return originalRemoveChild.call(this, child) as T;
  };

  const nodeValueDesc = Object.getOwnPropertyDescriptor(Node.prototype, 'nodeValue');
  const charDataDesc =
    typeof CharacterData === 'function'
      ? Object.getOwnPropertyDescriptor(CharacterData.prototype, 'data')
      : undefined;

  const syncReplacedTextNode = (textNode: Node) => {
    if (textNode.nodeType !== Node.TEXT_NODE || textNode.isConnected) return;
    const wrapper = fontWrapperByTextNode.get(textNode);
    if (wrapper && wrapper.isConnected && wrapper.parentNode) {
      const parent = wrapper.parentNode;
      try {
        originalReplaceChild.call(parent, textNode, wrapper);
        fontWrapperByTextNode.delete(textNode);
      } catch {
        wrapper.textContent = textNode.nodeValue;
      }
    }
  };

  if (nodeValueDesc && nodeValueDesc.set && nodeValueDesc.get) {
    const originalSet = nodeValueDesc.set;
    const originalGet = nodeValueDesc.get;
    Object.defineProperty(Node.prototype, 'nodeValue', {
      configurable: true,
      enumerable: nodeValueDesc.enumerable,
      get() {
        return originalGet.call(this);
      },
      set(val: string | null) {
        originalSet.call(this, val);
        syncReplacedTextNode(this);
      },
    });
  }

  if (charDataDesc && charDataDesc.set && charDataDesc.get) {
    const originalSet = charDataDesc.set;
    const originalGet = charDataDesc.get;
    Object.defineProperty(CharacterData.prototype, 'data', {
      configurable: true,
      enumerable: charDataDesc.enumerable,
      get() {
        return originalGet.call(this);
      },
      set(val: string) {
        originalSet.call(this, val);
        syncReplacedTextNode(this);
      },
    });
  }
}
