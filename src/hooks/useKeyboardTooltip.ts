import { useState } from "preact/hooks";

/**
 * Opens a tooltip while its trigger has keyboard focus, not after a click (which
 * would pin it open). Tooltip itself handles Escape.
 */
export function useKeyboardTooltip() {
  const [open, setOpen] = useState(false);
  const handlers = {
    onFocus: (e: FocusEvent) =>
      setOpen(e.currentTarget instanceof Element && e.currentTarget.matches(":focus-visible")),
    onBlur: () => setOpen(false),
  };
  return [open, handlers] as const;
}
