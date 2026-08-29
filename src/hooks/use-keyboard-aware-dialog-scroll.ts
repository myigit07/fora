"use client";

import { useEffect } from "react";

// Item 7 — mobile keyboard covering the active field in a scrollable quick-add
// dialog. There is no fully standard CSS fix (dvh units + keyboard behaviour
// differ per browser), so the reliable approach is: on focus of a form control
// inside a dialog marked `data-keyboard-aware`, scroll that control to NEAR THE
// TOP of its scroll container, and re-run when the VisualViewport resizes (the
// event that fires as the on-screen keyboard animates in and shrinks the view).
// Gated to mobile + open so desktop UX is untouched.

const FOCUSABLE = "input, textarea, select, [data-slot='select-trigger']";
const DIALOG_SELECTOR = '[data-keyboard-aware="true"]';
const TOP_MARGIN = 12;
// Wait for the keyboard to begin animating before measuring, else the field's
// rect is read against the pre-keyboard viewport.
const FOCUS_SETTLE_MS = 120;

function getScrollParent(el: HTMLElement, boundary: HTMLElement): HTMLElement {
  let node: HTMLElement | null = el.parentElement;
  while (node && node !== boundary.parentElement) {
    const style = getComputedStyle(node);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      node.scrollHeight > node.clientHeight
    ) {
      return node;
    }
    if (node === boundary) break;
    node = node.parentElement;
  }
  return boundary;
}

export function useKeyboardAwareDialogScroll(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    const scrollActiveIntoView = () => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return;
      const dialog = el.closest<HTMLElement>(DIALOG_SELECTOR);
      if (!dialog) return;
      const scroller = getScrollParent(el, dialog);
      const sRect = scroller.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const delta = eRect.top - sRect.top - TOP_MARGIN;
      if (Math.abs(delta) > 1) scroller.scrollBy({ top: delta, behavior: "smooth" });
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest?.(DIALOG_SELECTOR)) return;
      if (!target.matches?.(FOCUSABLE)) return;
      window.setTimeout(scrollActiveIntoView, FOCUS_SETTLE_MS);
    };

    document.addEventListener("focusin", onFocusIn);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", scrollActiveIntoView);

    return () => {
      document.removeEventListener("focusin", onFocusIn);
      vv?.removeEventListener("resize", scrollActiveIntoView);
    };
  }, [enabled]);
}
