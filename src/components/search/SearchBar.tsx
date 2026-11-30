import { useEffect, useId, useRef, useState } from "preact/hooks";
import { MagnifierIcon, WarningIcon } from "@/components/common/icons";
import { spokenIssue, type QueryIssue } from "@/services/queryIssues";
import { SearchHint } from "./SearchHint";
import "./SearchBar.css";

interface SearchBarProps {
  draftQ: string;
  onDraftQChange: (q: string) => void;
  onSubmit: () => void;
  placeholder?: string;
  disabled?: boolean;
  issue: QueryIssue | null;
  announceIssue: boolean;
  onBlur: () => void;
}

export function SearchBar({
  draftQ,
  onDraftQChange,
  onSubmit,
  placeholder = "Search titles and abstracts",
  disabled = false,
  issue,
  announceIssue,
  onBlur,
}: SearchBarProps) {
  const hintId = useId();
  const issueId = useId();
  const [focused, setFocused] = useState(false);
  const pressing = useRef(false);

  useEffect(() => {
    const press = () => (pressing.current = true);
    const release = () => (pressing.current = false);
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("pointerup", release, true);
    document.addEventListener("pointercancel", release, true);
    return () => {
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("pointerup", release, true);
      document.removeEventListener("pointercancel", release, true);
    };
  }, []);

  function handleBlur() {
    setFocused(false);
    if (!pressing.current) return onBlur();
    // A note shown mid-press moves the content below, and the release misses its target.
    const ended = new AbortController();
    const settle = () => {
      ended.abort();
      setTimeout(onBlur);
    };
    document.addEventListener("pointerup", settle, { signal: ended.signal });
    document.addEventListener("pointercancel", settle, { signal: ended.signal });
  }

  function handleSubmit(e?: Event) {
    e?.preventDefault();
    onSubmit();
  }

  return (
    <form onSubmit={handleSubmit} role="search" noValidate>
      <div class="search-bar-wrapper">
        <div class="search-bar">
          <span class="search-icon" aria-hidden="true">
            <MagnifierIcon />
          </span>
          <input
            type="search"
            aria-label="Search query"
            aria-describedby={issue ? `${hintId} ${issueId}` : hintId}
            aria-invalid={issue !== null}
            placeholder={placeholder}
            value={draftQ}
            onInput={(e) => onDraftQChange((e.target as HTMLInputElement).value)}
            onFocus={() => setFocused(true)}
            onBlur={handleBlur}
            // Not disabled: a disabled field loses focus, dropping a screen reader's place.
            readOnly={disabled}
          />
          <button type="submit" class="search-btn" disabled={disabled}>
            Search
          </button>
        </div>
        <SearchHint id={hintId} class="search-bar-hint" />
        {issue && (
          <div id={issueId} class="search-bar-issue">
            <WarningIcon />
            <div>
              <p class="search-bar-issue__title">{issue.title}</p>
              <p class="search-bar-issue__body">{issue.body}</p>
            </div>
          </div>
        )}
        {/* Always mounted, so filling it is announced; empty while the field has focus,
            so the note is read when the user leaves the box, never as they type. */}
        <div class="visually-hidden" role="status">
          {issue && announceIssue && !focused && spokenIssue(issue)}
        </div>
      </div>
    </form>
  );
}
