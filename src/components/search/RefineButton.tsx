import { Tooltip } from "@/components/common/Tooltip";
import { FilterIcon } from "@/components/common/icons";
import { useKeyboardTooltip } from "@/hooks/useKeyboardTooltip";
import "./RefineButton.css";

interface RefineButtonProps {
  count: number;
  disabled?: boolean;
  disabledReason?: string;
  onClick: () => void;
}

export function RefineButton({
  count,
  disabled = false,
  disabledReason,
  onClick,
}: RefineButtonProps) {
  const reason = disabled ? disabledReason : undefined;
  const tip = useKeyboardTooltip(reason);
  return (
    <button
      type="button"
      class="refine-btn"
      // aria-disabled, not disabled: the button stays focusable, so keyboard
      // users can reach the tooltip saying why.
      aria-disabled={disabled ? "true" : undefined}
      onClick={disabled ? undefined : onClick}
      {...tip.triggerProps}
    >
      {/* Always inside the button, so toggling `disabled` doesn't remount the button and drop focus.
          The body carries the padding, so the whole button is the hover target. */}
      <Tooltip text={reason} open={tip.open}>
        <span class="refine-btn__body">
          <FilterIcon size={14} />
          <span class="refine-btn__label">Refine</span>
          {count > 0 && <span class="refine-btn__count">{count}</span>}
        </span>
      </Tooltip>
      {tip.description}
    </button>
  );
}
