import { useId } from "preact/hooks";
import { AccessibleDescription } from "@/components/common/AccessibleDescription";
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
  const descriptionId = useId();
  const reason = disabled ? disabledReason : undefined;
  const button = (
    <button
      type="button"
      class="refine-btn"
      // aria-disabled, not disabled: the button stays focusable, so keyboard
      // users can reach the tooltip saying why.
      aria-disabled={disabled ? "true" : undefined}
      onClick={disabled ? undefined : onClick}
      aria-describedby={reason ? descriptionId : undefined}
    >
      <FilterIcon size={14} />
      <span class="refine-btn__label">Refine</span>
      {count > 0 && <span class="refine-btn__count">{count}</span>}
      {reason && <AccessibleDescription id={descriptionId} text={reason} />}
    </button>
  );
  return reason
    ? <Tooltip text={reason}>{button}</Tooltip>
    : button;
}
