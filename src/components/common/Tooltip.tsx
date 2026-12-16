import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useKeyboardTooltip } from "@/hooks/useKeyboardTooltip";
import "./Tooltip.css";

interface TooltipProps {
  /** When undefined or empty, the trigger renders without tooltip behavior. */
  text: string | undefined;
  /** Forces the bubble open, for triggers whose focus lives on an ancestor. */
  open?: boolean;
  children: ComponentChildren;
}

/**
 * Wrap a trigger element to show a hover/keyboard-focus tooltip with the given text.
 * The trigger inside is responsible for its own cursor, tabIndex, and focus
 * outline; this component only provides the bubble.
 */
export function Tooltip({ text, open = false, children }: TooltipProps) {
  if (!text) return <>{children}</>;
  return (
    <TooltipTrigger text={text} open={open}>
      {children}
    </TooltipTrigger>
  );
}

const GAP = 8; // px between the trigger and the bubble
const MARGIN = 8; // px the bubble keeps from the viewport edges
// Escape events a tooltip has used. Other bubbles still act on these, so one press
// hides every bubble showing.
const tooltipEscapes = new WeakSet<Event>();

function TooltipTrigger({
  text,
  open,
  children,
}: {
  text: string;
  open: boolean;
  children: ComponentChildren;
}) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, focusHandlers] = useKeyboardTooltip();
  const [dismissed, setDismissed] = useState(false);
  const wanted = hovered || focused || open;
  // A dismissal lasts until hover, focus and `open` have all ended.
  if (dismissed && !wanted) setDismissed(false);
  const shown = wanted && !dismissed;

  // Escape dismisses the bubble (WCAG 1.4.13). Listened for on the document, since a hovered
  // trigger rarely has focus, and skipped when the focused control has already handled it.
  useEffect(() => {
    if (!shown) return;
    const dismiss = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (e.defaultPrevented && !tooltipEscapes.has(e))) return;
      // Prevented, so a menu or the drawer doesn't also act on this Escape.
      e.preventDefault();
      tooltipEscapes.add(e);
      setDismissed(true);
    };
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [shown]);

  // showPopover() lifts the bubble into the top layer, where it escapes every
  // ancestor's overflow and stacking context (drawer/map scroll boxes) without
  // a portal. We position it by hand for universal support; unmounting on hide
  // clears the top layer, so no hidePopover() is needed.
  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    const trigger = triggerRef.current;
    if (!shown || !bubble || !trigger) return;

    // Re-runs when `text` changes mid-hover; showPopover() throws if already open.
    try {
      bubble.showPopover?.(); // absent in jsdom and pre-2024 engines
    } catch {
      // already open
    }

    const r = trigger.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = bubble;
    const centerX = r.left + r.width / 2;
    const half = w / 2;
    const left = Math.max(
      MARGIN + half,
      Math.min(centerX, window.innerWidth - MARGIN - half),
    );
    // Prefer above; flip below when it won't clear the viewport top.
    const above = r.top - GAP - h >= MARGIN;
    const top = above ? r.top - GAP - h : r.bottom + GAP;
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
    bubble.dataset.placement = above ? "above" : "below";
    // Keep the tail over the trigger when the bubble is clamped to the edge.
    bubble.style.setProperty("--tail-x", `${centerX - left}px`);
    bubble.style.setProperty("--gap", `${GAP}px`);
  }, [shown, text]);

  return (
    <span
      ref={triggerRef}
      class="tooltip"
      data-tooltip={text}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={focusHandlers.onFocus}
      onBlurCapture={focusHandlers.onBlur}
    >
      {children}
      {shown && (
        <div
          ref={bubbleRef}
          class="tooltip__bubble"
          popover="manual"
          aria-hidden="true"
          // The bubble sits inside its trigger's label or button; keep its clicks
          // from ticking or pressing them.
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {text}
        </div>
      )}
    </span>
  );
}
