import { Tooltip } from "@/components/common/Tooltip";
import { FilterIcon } from "@/components/common/icons";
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
  const button = (
    <button
      type="button"
      class="refine-btn"
      // aria-disabled, not disabled: the button stays focusable, so keyboard
      // users can reach the tooltip saying why.
      aria-disabled={disabled ? "true" : undefined}
      onClick={disabled ? undefined : onClick}
    >
      <FilterIcon size={14} />
      <span class="refine-btn__label">Refine</span>
      {count > 0 && <span class="refine-btn__count">{count}</span>}
    </button>
  );
  return disabled && disabledReason
    ? <Tooltip text={disabledReason}>{button}</Tooltip>
    : button;
}
