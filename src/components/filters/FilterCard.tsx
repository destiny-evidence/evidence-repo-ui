import type { ComponentChildren } from "preact";
import { useId, useRef } from "preact/hooks";
import { ChevronDownIcon, ChevronRightIcon } from "@/components/common/icons";
import { AccessibleDescription } from "@/components/common/AccessibleDescription";
import { Tooltip } from "@/components/common/Tooltip";
import { useKeyboardTooltip } from "@/hooks/useKeyboardTooltip";
import { MatchedText } from "./MatchedText";
import "./FilterCard.css";

interface FilterCardProps {
  title: string;
  titleTooltip?: string;
  summary?: string;
  expanded: boolean;
  onToggle: () => void;
  hidden?: boolean;
  highlight?: string;
  onFocusWithin?: (inside: boolean) => void;
  children: ComponentChildren;
}

export function FilterCard({
  title,
  titleTooltip,
  summary,
  expanded,
  onToggle,
  hidden,
  highlight,
  onFocusWithin,
  children,
}: FilterCardProps) {
  const [tipOpen, tipHandlers] = useKeyboardTooltip();
  const cardRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const titleId = useId();
  const descriptionId = useId();
  const showSummary = !!summary;

  function toggle() {
    onToggle();
    // When opening, reveal the freshly-shown content if it sits below the fold
    // of a scrollable container (the map config panel / the drawer body). Wait
    // a frame so the panel has expanded before measuring; block:"nearest" keeps
    // the move minimal and the header in view.
    if (!expanded) {
      requestAnimationFrame(() => {
        cardRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
      });
    }
  }

  return (
    <div
      class="filter-card"
      ref={cardRef}
      hidden={hidden}
      onFocusIn={() => onFocusWithin?.(true)}
      onFocusOut={() => onFocusWithin?.(false)}
    >
      <button
        class="filter-card__header"
        type="button"
        onClick={toggle}
        {...tipHandlers}
        aria-expanded={expanded}
        aria-controls={panelId}
        aria-describedby={titleTooltip ? descriptionId : undefined}
      >
        <Tooltip text={titleTooltip} open={tipOpen}>
          <span
            id={titleId}
            class={
              titleTooltip
                ? "filter-card__title filter-card__title--has-tooltip"
                : "filter-card__title"
            }
          >
            <MatchedText text={title} term={highlight} />
          </span>
        </Tooltip>
        {showSummary && (
          <span class="filter-card__summary">{summary}</span>
        )}
        {titleTooltip && <AccessibleDescription id={descriptionId} text={titleTooltip} />}
        <span class="filter-card__arrow" aria-hidden="true">
          {expanded ? <ChevronDownIcon /> : <ChevronRightIcon />}
        </span>
      </button>
      <div
        id={panelId}
        class="filter-card__panel"
        hidden={!expanded}
        // Named by the title alone, so a screen reader landing on an option hears its scheme.
        role="group"
        aria-labelledby={titleId}
      >
        {children}
      </div>
    </div>
  );
}
