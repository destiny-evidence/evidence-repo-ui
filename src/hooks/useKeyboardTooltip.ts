import { useState } from "preact/hooks";

/**
 * Opens a tooltip while its trigger has keyboard focus, not after a click (which
 * would pin it open), and lets Escape dismiss it before anything else.
 */
export function useKeyboardTooltip() {
  const [open, setOpen] = useState(false);
  const handlers = {
    onFocus: (e: FocusEvent) =>
      setOpen(e.currentTarget instanceof Element && e.currentTarget.matches(":focus-visible")),
    onBlur: () => setOpen(false),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !open) return;
      // Prevented, so this Escape doesn't also close the drawer.
      e.preventDefault();
      setOpen(false);
    },
  };
  return [open, handlers] as const;
}
