import { useId } from "preact/hooks";
import { AccessibleDescription } from "@/components/common/AccessibleDescription";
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
  const [tipOpen, tipHandlers] = useKeyboardTooltip();
  const descriptionId = useId();
  const reason = disabled ? disabledReason : undefined;
  return (
    <button
      type="button"
      class="refine-btn"
      // aria-disabled, not disabled: the button stays focusable, so keyboard
      // users can reach the tooltip saying why.
      aria-disabled={disabled ? "true" : undefined}
      onClick={disabled ? undefined : onClick}
      {...tipHandlers}
      aria-describedby={reason ? descriptionId : undefined}
    >
      {/* Always inside the button, so toggling `disabled` doesn't remount it and drop focus.
          The body carries the padding, so the whole button is the hover target. */}
      <Tooltip text={reason} open={tipOpen}>
        <span class="refine-btn__body">
          <FilterIcon size={14} />
          <span class="refine-btn__label">Refine</span>
          {count > 0 && <span class="refine-btn__count">{count}</span>}
        </span>
      </Tooltip>
      {reason && <AccessibleDescription id={descriptionId} text={reason} />}
    </button>
  );
}
