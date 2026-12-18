import { useId, useState } from "preact/hooks";

/**
 * Opens a tooltip while its trigger has keyboard focus, not after a click (which
 * would pin it open), and describes the trigger with `text`. Tooltip handles Escape.
 */
export function useKeyboardTooltip(text?: string) {
  const [open, setOpen] = useState(false);
  const descriptionId = useId();
  const triggerProps = {
    onFocus: (e: FocusEvent) =>
      setOpen(e.target instanceof Element && e.target.matches(":focus-visible")),
    onBlur: () => setOpen(false),
    "aria-describedby": text ? descriptionId : undefined,
  };
  // `hidden` keeps it off screen and out of any accessible name, yet screen readers
  // still read it as the description.
  const description = text ? (
    <span id={descriptionId} hidden>
      {text}
    </span>
  ) : null;
  return { open, triggerProps, description };
}
