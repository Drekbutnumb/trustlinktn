/**
 * Finding the part a step lights up: `data-guide="<anchor>"` on the real pages (one per anchor
 * per page), the first one shown wins. `data-guide-alt="<anchor>"` marks a stand-in used only
 * when the main part is not shown (the states legend lives in the home's right column, hidden
 * under 1180px: the first dispute's state badge stands in for it).
 */

export const ANCHOR_ATTR = "data-guide";
export const ALT_ATTR = "data-guide-alt";

/** On screen in the layout (not `display: none`, not hidden, not a zero box). */
export function isShown(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement) || !el.isConnected) return false;
  const box = el.getBoundingClientRect();
  if (box.width < 2 || box.height < 2) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== "hidden" && style.display !== "none";
}

export function queryAnchor(anchor: string, root: ParentNode = document): HTMLElement | null {
  const value = anchor.replace(/["\\]/g, "");
  for (const attr of [ANCHOR_ATTR, ALT_ATTR]) {
    for (const el of root.querySelectorAll(`[${attr}="${value}"]`)) if (isShown(el)) return el;
  }
  return null;
}

/**
 * The part once it is there (a page still loading its list): looks at every change of the page
 * (MutationObserver, at most once a frame) and every 200 ms (a part that only becomes visible),
 * gives up after `timeout` ms with `null`.
 */
export function waitForAnchor(
  anchor: string,
  timeout: number,
  signal?: AbortSignal,
): Promise<HTMLElement | null> {
  const now = queryAnchor(anchor);
  if (now || signal?.aborted) return Promise.resolve(now);
  return new Promise((resolve) => {
    let done = false;
    let frame = 0;
    const finish = (el: HTMLElement | null) => {
      if (done) return;
      done = true;
      observer.disconnect();
      window.clearInterval(poll);
      window.clearTimeout(limit);
      cancelAnimationFrame(frame);
      signal?.removeEventListener("abort", onAbort);
      resolve(el);
    };
    const check = () => {
      frame = 0;
      const el = queryAnchor(anchor);
      if (el) finish(el);
    };
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(check);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const poll = window.setInterval(check, 200);
    const limit = window.setTimeout(() => finish(null), timeout);
    const onAbort = () => finish(null);
    signal?.addEventListener("abort", onAbort);
  });
}

/** Resolves when `test()` holds (checked every 50 ms) or after `timeout` ms; `false` if aborted. */
export function waitUntil(
  test: () => boolean,
  timeout: number,
  signal?: AbortSignal,
): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve(false);
    if (test()) return resolve(true);
    const started = Date.now();
    const id = window.setInterval(() => {
      if (signal?.aborted) {
        window.clearInterval(id);
        resolve(false);
      } else if (test() || Date.now() - started >= timeout) {
        window.clearInterval(id);
        resolve(true);
      }
    }, 50);
  });
}

export const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<boolean>((resolve) => {
    const id = window.setTimeout(() => resolve(!signal?.aborted), ms);
    signal?.addEventListener("abort", () => {
      window.clearTimeout(id);
      resolve(false);
    });
  });

/** The nearest ancestor that scrolls on its own (the home's right column), else `null`. */
export function scrollBox(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    const { overflowY } = window.getComputedStyle(node);
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      node.scrollHeight > node.clientHeight + 1
    )
      return node;
  }
  return null;
}

/** Another window of the page is open (a dialog, a sheet): the guide waits its turn. */
export function otherWindowOpen(): boolean {
  return (
    document.body.hasAttribute("data-scroll-locked") ||
    document.querySelector('[aria-modal="true"]:not([data-guide-own])') !== null
  );
}
