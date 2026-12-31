/**
 * Keeps React working on a page that the browser translates.
 *
 * Translators replace pieces of text in the page with their own. React doesn't know: it keeps the
 * pieces it made, and fails when it has to add or remove something beside one that is gone, which
 * replaces the whole page with an error. Or it writes new text into a piece that nobody sees.
 *
 *     React made      <button>[Pause][ 5 min]</button>
 *     translated      <button><font>暂停 5 分钟</font></button>
 *     React changes it → first back to what React made, then the change. The translator sees new
 *     text and translates it again.
 *
 * So this file remembers what an element held before it was translated. Chrome, Firefox and Safari
 * each change a page in their own way. That doesn't matter here, because the browser reports every
 * change to a page and the report is enough to go back, one change at a time.
 *
 * What React itself changes must not count as a translation. React uses the functions of `Node`
 * that are wrapped below. A translator doesn't go through them: it runs apart from the page's code.
 */
type Before = {
  children: Node[];
  /** The text of each piece in `children`. Translators merge pieces and empty others. */
  texts: Map<Node, string>;
  /** What the translator put in. Anything else in the element is left alone. */
  added: Set<Node>;
};

const REPORT_EVERYTHING: MutationObserverInit = {
  subtree: true,
  childList: true,
  characterData: true,
  characterDataOldValue: true,
};

/** `instrumentation-client.ts` calls this once, before React starts. Returns how to undo it. */
export function keepTranslatedPagesWorking(): () => void {
  const proto = Node.prototype;
  const { insertBefore, removeChild, appendChild } = proto;
  const nodeValue = Object.getOwnPropertyDescriptor(proto, "nodeValue")!;
  const textContent = Object.getOwnPropertyDescriptor(proto, "textContent")!;

  const translated = new WeakMap<Node, Before>();
  /** The element that each piece of text in `translated` belongs to. */
  const homes = new WeakMap<Node, Node>();
  let isOwnChange = false;
  const observer = new MutationObserver((records) => {
    // The browser may have planned this report before the page's own code started.
    if (!isOwnChange) remember(records);
    // A translator that answers at once does so right after this, so its changes count again.
    isOwnChange = false;
  });

  function remember(records: MutationRecord[]) {
    const isText = (node: Node) => node.nodeType === Node.TEXT_NODE;
    const oldTexts = new Map<Node, string>();
    const changes = new Map<Node, MutationRecord[]>();
    for (const record of records) {
      const { type, target } = record;
      if (type === "characterData") {
        // The first one is the oldest.
        if (!oldTexts.has(target)) oldTexts.set(target, record.oldValue ?? "");
      } else if (changes.has(target)) changes.get(target)!.push(record);
      else changes.set(target, [record]);
    }

    for (const [element, list] of changes) {
      // The text editor changes its own text, and React has nothing in there. A <textarea> gets a new
      // piece of text at every key. In <head> there are the styles of browser extensions.
      if (element instanceof Element && element.closest("[contenteditable], textarea, head")) continue;
      let before = translated.get(element);
      // An element whose text is all there wasn't translated. An extension may have added something.
      const isTranslated =
        list.some(({ removedNodes }) =>
          [...removedNodes].some((node) => isText(node) || before?.added.has(node)),
        ) || [...element.childNodes].some((node) => oldTexts.has(node));
      if (!isTranslated) continue;
      if (!before) {
        const children = childrenBefore(element, list);
        const texts = new Map<Node, string>();
        for (const child of children.filter(isText)) {
          texts.set(child, oldTexts.get(child) ?? child.nodeValue ?? "");
          homes.set(child, element);
        }
        before = { children, texts, added: new Set() };
        translated.set(element, before);
      }
      for (const { addedNodes } of list) addedNodes.forEach((node) => before.added.add(node));
    }
  }

  function restore(element: Node) {
    const before = translated.get(element);
    if (!before) return;
    translated.delete(element);
    const { children, texts, added } = before;
    for (const child of children) added.delete(child);
    for (const node of added) if (node.parentNode === element) removeChild.call(element, node);
    // Only what is out of place moves, because an element that moves loses the focus.
    let next = element.firstChild;
    for (const child of children) {
      if (child === next) next = next.nextSibling;
      else insertBefore.call(element, child, next);
      if (texts.has(child)) nodeValue.set!.call(child, texts.get(child));
      else restoreInside(child);
    }
  }

  /** Safari can spread one sentence over an element and the elements in it. */
  function restoreInside(element: Node) {
    restore(element);
    element.childNodes.forEach(restoreInside);
  }

  /** Call this before the page's own code changes something. */
  function startOwnChange() {
    if (isOwnChange) return;
    remember(observer.takeRecords());
    isOwnChange = true;
    // Runs once React is done, and before the observer would hear of it.
    queueMicrotask(() => {
      if (!isOwnChange) return;
      observer.takeRecords();
      isOwnChange = false;
    });
  }

  proto.insertBefore = function <T extends Node>(this: Node, node: T, child: Node | null) {
    startOwnChange();
    restore(this);
    return insertBefore.call(this, node, child) as T;
  };
  proto.appendChild = function <T extends Node>(this: Node, node: T) {
    startOwnChange();
    restore(this);
    return appendChild.call(this, node) as T;
  };
  proto.removeChild = function <T extends Node>(this: Node, child: T) {
    startOwnChange();
    restore(this);
    return removeChild.call(this, child) as T;
  };
  Object.defineProperty(proto, "nodeValue", {
    ...nodeValue,
    set(this: Node, value: string | null) {
      startOwnChange();
      const home = homes.get(this);
      if (home) restore(home);
      // If an element holds only one text, React writes into the piece that is there. Here that is the
      // translator's, so what the element held before is out of date.
      const parent = this.parentNode;
      if (parent && translated.get(parent)?.added.has(this)) translated.delete(parent);
      nodeValue.set!.call(this, value);
    },
  });
  Object.defineProperty(proto, "textContent", {
    ...textContent,
    set(this: Node, value: string | null) {
      startOwnChange();
      // Everything in it goes away.
      translated.delete(this);
      textContent.set!.call(this, value);
    },
  });
  observer.observe(document, REPORT_EVERYTHING);

  return () => {
    observer.disconnect();
    Object.assign(proto, { insertBefore, appendChild, removeChild });
    Object.defineProperty(proto, "nodeValue", nodeValue);
    Object.defineProperty(proto, "textContent", textContent);
  };
}

/** What the element held before these changes, by taking them back from the last to the first. */
function childrenBefore(element: Node, records: MutationRecord[]): Node[] {
  const children = [...element.childNodes] as Node[];
  for (const { addedNodes, removedNodes, previousSibling, nextSibling } of [...records].reverse()) {
    for (const node of addedNodes) {
      const index = children.indexOf(node);
      if (index >= 0) children.splice(index, 1);
    }
    const after = nextSibling ? children.indexOf(nextSibling) : children.length;
    const index = after >= 0 ? after : previousSibling ? children.indexOf(previousSibling) + 1 : 0;
    children.splice(index, 0, ...removedNodes);
  }
  return children;
}
