import { useEffect, useRef } from "react";

const FOCUSABLE_SELECTOR =
  'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function isElementVisible(element: HTMLElement): boolean {
  if (element.hasAttribute("disabled")) return false;
  if (element.getAttribute("aria-hidden") === "true") return false;
  return element.tabIndex !== -1;
}

function queryFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter(isElementVisible);
}

function prepareDialogRoot(root: HTMLElement): () => void {
  const hadTabIndex = root.hasAttribute("tabindex");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  if (!hadTabIndex) root.setAttribute("tabindex", "-1");
  return () => {
    if (!hadTabIndex) root.removeAttribute("tabindex");
    root.removeAttribute("role");
    root.removeAttribute("aria-modal");
  };
}

function resolveFocusWrapTarget(
  event: KeyboardEvent,
  items: HTMLElement[],
  root: HTMLElement,
): HTMLElement | null {
  const activeElement = document.activeElement as HTMLElement | null;
  if (event.shiftKey) {
    const wraps = activeElement === items[0] || activeElement === root;
    return wraps ? items[items.length - 1] : null;
  }
  return activeElement === items[items.length - 1] ? items[0] : null;
}

function handleModalKeyDown(
  event: KeyboardEvent,
  root: HTMLElement,
  onEscape: () => void,
) {
  if (event.key === "Escape") {
    event.preventDefault();
    onEscape();
    return;
  }
  if (event.key !== "Tab") return;
  const items = queryFocusable(root);
  if (items.length === 0) {
    event.preventDefault();
    root.focus({ preventScroll: true });
    return;
  }
  const wrapTarget = resolveFocusWrapTarget(event, items, root);
  if (wrapTarget) {
    event.preventDefault();
    wrapTarget.focus({ preventScroll: true });
  }
}

function trapModalFocus(
  root: HTMLElement,
  onEscape: () => void,
): () => void {
  const restoreRoot = prepareDialogRoot(root);
  (queryFocusable(root)[0] ?? root).focus({ preventScroll: true });
  const handleKeyDown = (event: KeyboardEvent) =>
    handleModalKeyDown(event, root, onEscape);
  root.addEventListener("keydown", handleKeyDown);
  return () => {
    root.removeEventListener("keydown", handleKeyDown);
    restoreRoot();
  };
}

export function useModalFocusContainment(
  active: boolean,
  testID: string,
  onEscape?: () => void,
) {
  const escapeRef = useRef(onEscape);
  useEffect(() => {
    escapeRef.current = onEscape;
  }, [onEscape]);

  useEffect(() => {
    if (!active || typeof document === "undefined") return;
    const previousFocus = document.activeElement as HTMLElement | null;
    let cleanup: (() => void) | undefined;
    const timer = setTimeout(() => {
      const root = document.querySelector(
        `[data-testid="${testID}"]`,
      ) as HTMLElement | null;
      if (root) cleanup = trapModalFocus(root, () => escapeRef.current?.());
    }, 0);
    return () => {
      clearTimeout(timer);
      cleanup?.();
      previousFocus?.focus?.({ preventScroll: true });
    };
  }, [active, testID]);
}
