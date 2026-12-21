import { useLayoutEffect, useRef } from "react";

const dialog = '[role="dialog"][aria-modal="true"]';

function controls(panel: HTMLElement) {
  return Array.from(panel.querySelectorAll<HTMLElement>(
    'button, input, select, textarea, a[href], summary, [tabindex]',
  )).filter((node) =>
    node.tabIndex >= 0 && !node.matches(":disabled") &&
    !node.closest("[inert]") && node.getClientRects().length > 0 &&
    getComputedStyle(node).visibility !== "hidden",
  );
}

// The confirmation is rendered before its parent in the shell but sits above it.
export function useDialogAccessibility() {
  const shell = useRef<HTMLDivElement>(null);
  const active = useRef<HTMLElement | null>(null);
  const lastFocus = useRef(new WeakMap<HTMLElement, HTMLElement>());
  const blocked = useRef(new Set<HTMLElement>());
  const unlock = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    const root = shell.current!;
    const inertElements = blocked.current;
    const remember = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !root.contains(target)) return;
      // Keep a separate return point for the page and each underlying dialog.
      const owner = target.closest<HTMLElement>(dialog) ?? root;
      lastFocus.current.set(owner, target);
    };
    const handleTab = (event: KeyboardEvent) => {
      const panel = active.current;
      if (!panel || event.key !== "Tab" || event.defaultPrevented) return;
      // Portaled pickers manage their own keyboard navigation.
      if (event.target instanceof Element && !panel.contains(event.target) &&
          event.target.closest('[role="listbox"], [role="dialog"]')) return;
      const items = controls(panel);
      const first = items[0] ?? panel;
      const last = items.at(-1) ?? panel;
      const focused = document.activeElement;
      if (!panel.contains(focused) || focused === panel ||
          focused === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    root.addEventListener("focusin", remember);
    document.addEventListener("keydown", handleTab);
    return () => {
      root.removeEventListener("focusin", remember);
      document.removeEventListener("keydown", handleTab);
      inertElements.forEach((node) => { node.removeAttribute("inert"); });
      inertElements.clear();
      unlock.current?.();
      unlock.current = null;
      active.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const root = shell.current!;
    const panel = root.querySelector<HTMLElement>('[data-confirmation="true"]')
      ?? root.querySelector<HTMLElement>(dialog);
    const previous = active.current;
    if (!previous && !panel) return;
    active.current = panel;

    if (panel && !unlock.current) {
      const { style } = document.body;
      const overflow = style.overflow;
      style.overflow = "hidden";
      unlock.current = () => { style.overflow = overflow; };
    } else if (!panel) {
      unlock.current?.();
      unlock.current = null;
    }

    // Preserve live notifications and never remove inert set by another owner.
    for (const child of blocked.current) {
      if (!panel || !child.isConnected || child.contains(panel)) {
        child.removeAttribute("inert");
        blocked.current.delete(child);
      }
    }
    if (panel) {
      for (const child of Array.from(root.children)) {
        if (!(child instanceof HTMLElement) || child.inert || child.contains(panel) ||
            child.matches('[data-toast], [role="status"]')) continue;
        child.setAttribute("inert", "");
        blocked.current.add(child);
      }
    }
    if (previous === panel || panel?.contains(document.activeElement)) return;
    const target = lastFocus.current.get(panel ?? root);
    if (target?.isConnected && !target.matches(":disabled") && !target.closest("[inert]")) {
      target.focus({ preventScroll: true });
    }
    if (panel && !panel.contains(document.activeElement)) {
      (controls(panel)[0] ?? panel).focus({ preventScroll: true });
    }
  });

  return shell;
}
