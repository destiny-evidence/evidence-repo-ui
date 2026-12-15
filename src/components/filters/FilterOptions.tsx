import { useId, useState } from "preact/hooks";
import { AccessibleDescription } from "@/components/common/AccessibleDescription";
import { Tooltip } from "../common/Tooltip";
import { useKeyboardTooltip } from "@/hooks/useKeyboardTooltip";
import { MatchedText } from "./MatchedText";
import "./FilterOptions.css";

const countFormatter = new Intl.NumberFormat();

/**
 * The option's count, or undefined before the first response. Once a response
 * has arrived, an option missing from it has 0 matches (terms aggregations
 * omit 0-buckets). Keyed on `counts != null` alone so greyed-out rows stay
 * greyed out through a refetch.
 */
export function resolveCount(
  counts: ReadonlyMap<string, number> | null,
  id: string,
): number | undefined {
  const raw = counts?.get(id);
  return raw !== undefined ? raw : counts != null ? 0 : undefined;
}

/**
 * Every option selected at any point in this draft. Seeded from the applied
 * selection and grown on every change, so a row whose count later drops to 0
 * can still be re-ticked after un-ticking.
 */
export function useEverSelected(
  initial: Iterable<string>,
): [ReadonlySet<string>, (next: Iterable<string>) => void] {
  const [everSelected, setEverSelected] = useState<ReadonlySet<string>>(
    () => new Set(initial),
  );
  const record = (next: Iterable<string>) => {
    setEverSelected((current) => new Set([...current, ...next]));
  };
  return [everSelected, record];
}

interface FilterOptionRowProps {
  label: string;
  labelTooltip?: string;
  highlight?: string;
  altLabel?: string;
  count: number | undefined;
  countTooltip?: string;
  countsLoading: boolean;
  countNoun: string;
  checked: boolean;
  indeterminate?: boolean;
  everSelected: boolean;
  onToggle: () => void;
}

/** One checkbox row with its live result count. */
export function FilterOptionRow({
  label,
  labelTooltip,
  highlight,
  altLabel,
  count,
  countTooltip,
  countsLoading,
  countNoun,
  checked,
  indeterminate = false,
  everSelected,
  onToggle,
}: FilterOptionRowProps) {
  // 0 + unselected = guaranteed-empty pick → disable. Rows selected now or
  // earlier in this draft stay enabled, so un-ticking one is undoable.
  const isEmpty = count === 0 && !checked && !everSelected;
  // An empty row with a definition stays focusable, so keyboard users can read it.
  const emptyWithDefinition = isEmpty && !!labelTooltip;
  const [tipOpen, tipHandlers] = useKeyboardTooltip();
  const descriptionId = useId();
  const hasCount = count !== undefined && count > 0;
  // The checkbox is the row's only Tab stop, so its focus shows every note.
  const focusTip = [labelTooltip, hasCount ? countTooltip : undefined]
    .filter(Boolean)
    .join(" ");
  const rowClass = `filter-options__row${
    isEmpty ? " filter-options__row--empty" : ""
  }`;
  const named = (
    <Tooltip text={tipOpen ? focusTip : labelTooltip} open={tipOpen}>
      <span
        class={`filter-options__label${
          labelTooltip ? " filter-options__label--has-tooltip" : ""
        }`}
      >
        <MatchedText text={label} term={highlight} />
      </span>
    </Tooltip>
  );
  const countNode = hasCount && (
    <span
      class={`filter-options__count${countsLoading ? " is-updating" : ""}${
        countTooltip ? " filter-options__count--has-tooltip" : ""
      }`}
      aria-label={`${countFormatter.format(count)} ${countNoun}`}
    >
      {countFormatter.format(count)}
    </span>
  );
  return (
    <>
      <label class={rowClass}>
        <input
          class="filter-options__checkbox"
          type="checkbox"
          checked={checked}
          indeterminate={indeterminate && !checked}
          disabled={isEmpty && !emptyWithDefinition}
          aria-disabled={emptyWithDefinition ? "true" : undefined}
          onClick={emptyWithDefinition ? (e) => e.preventDefault() : undefined}
          onChange={onToggle}
          aria-describedby={focusTip ? descriptionId : undefined}
          {...tipHandlers}
        />
        {altLabel ? (
          // One flex item: the name, and the alternate label that matched on its own line.
          <span>
            {named}{" "}
            <span class="filter-options__alt-label">
              Matches: <MatchedText text={altLabel} term={highlight} />
            </span>
          </span>
        ) : (
          named
        )}
        {countNode && (
          <span class="filter-options__count-slot">
            {countTooltip ? (
              <Tooltip text={countTooltip}>{countNode}</Tooltip>
            ) : (
              countNode
            )}
          </span>
        )}
      </label>
      {focusTip && <AccessibleDescription id={descriptionId} text={focusTip} />}
    </>
  );
}
