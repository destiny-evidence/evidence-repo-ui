import { useEffect, useRef, useState } from "preact/hooks";
import type { AxisBandCell, AxisBands } from "@/services/evidenceMap";

type Direction = "next" | "previous" | "parent" | "child" | "first" | "last";

// Moving along an axis follows its headings in the order shown; moving across
// it steps between a heading and its parent or first child.
const KEY_DIRECTIONS: Record<"row" | "column", Record<string, Direction>> = {
  column: {
    ArrowRight: "next",
    ArrowLeft: "previous",
    ArrowUp: "parent",
    ArrowDown: "child",
    Home: "first",
    End: "last",
  },
  row: {
    ArrowDown: "next",
    ArrowUp: "previous",
    ArrowLeft: "parent",
    ArrowRight: "child",
    Home: "first",
    End: "last",
  },
};

export type HeadingControl = "toggle" | "search";

// A heading's own focus target: its toggle when it has one, else its Search link.
export function primaryControl(
  cell: AxisBandCell,
  canToggle: boolean,
  canOpen: boolean,
): HeadingControl | null {
  if (cell.hasChildren && canToggle) return "toggle";
  const isBand = cell.expanded && cell.hasChildren;
  if (!isBand && canOpen) return "search";
  return null;
}

export interface HeadingNavigation {
  // The heading whose controls are in the Tab order; the rest of the axis is
  // reached with the arrow keys.
  tabStopKey: string | null;
  register: (key: string, el: HTMLButtonElement | null) => void;
  onFocus: (key: string) => void;
  onKeyDown: (key: string, event: KeyboardEvent) => void;
  onToggle: ((key: string) => void) | undefined;
  reset: () => void;
}

export function useHeadingNavigation(
  bands: AxisBands | undefined,
  axis: "row" | "column",
  onToggle: ((key: string) => void) | undefined,
  canOpen: boolean,
): HeadingNavigation {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const targets = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocusKey = useRef<string | null>(null);

  // A rail lists each heading just before its children, so flattening it
  // gives the order the headings are shown in.
  const headings = (bands?.rail.flat() ?? []).filter(
    (cell) => primaryControl(cell, onToggle !== undefined, canOpen) !== null,
  );
  const tabStopKey = headings.some((cell) => cell.key === activeKey)
    ? activeKey
    : (headings[0]?.key ?? null);

  // Expanding a row heading re-mounts its table row, which drops focus.
  useEffect(() => {
    const key = pendingFocusKey.current;
    pendingFocusKey.current = null;
    if (!key) return;
    const target = targets.current.get(key);
    if (target && document.activeElement !== target) target.focus();
  }, [bands]);

  function register(key: string, el: HTMLButtonElement | null) {
    if (el) targets.current.set(key, el);
    else targets.current.delete(key);
  }

  function onKeyDown(key: string, event: KeyboardEvent) {
    const direction = KEY_DIRECTIONS[axis][event.key];
    // Leave modified arrows to the browser and OS, e.g. Cmd+← for Back.
    if (!direction || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    event.preventDefault();
    const index = headings.findIndex((cell) => cell.key === key);
    if (index < 0) return;
    const cell = headings[index];
    const targetKey = {
      next: headings[index + 1]?.key,
      previous: headings[index - 1]?.key,
      parent: cell.parentKey,
      child: cell.firstChildKey,
      first: headings[0].key,
      last: headings[headings.length - 1].key,
    }[direction];
    if (targetKey) targets.current.get(targetKey)?.focus();
  }

  return {
    tabStopKey,
    register,
    onFocus: setActiveKey,
    onKeyDown,
    onToggle: onToggle
      ? (key: string) => {
          pendingFocusKey.current = key;
          onToggle(key);
        }
      : undefined,
    reset: () => setActiveKey(null),
  };
}
