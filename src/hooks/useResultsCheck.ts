import { useEffect, useRef, useState } from "preact/hooks";

export type ResultsCheckStatus = "idle" | "checking" | "empty" | "error";

export const CHECKING_LABEL = "Checking…";
export const CHECK_FAILED_MESSAGE = "Couldn’t check the search. Try again.";

/**
 * Checks a search has results before it is applied. Callers `reset` on every
 * edit, so the reply to a check the user has moved on from is dropped.
 */
export function useResultsCheck() {
  const [status, setStatus] = useState<ResultsCheckStatus>("idle");
  // Bumped by every reset and unmount, so a reply still in flight knows it's
  // stale.
  const attempt = useRef(0);

  useEffect(
    () => () => {
      attempt.current++;
    },
    [],
  );

  function reset() {
    attempt.current++;
    setStatus("idle");
  }

  // True once `count` finds results, unless the check was reset meanwhile.
  async function hasResults(count: Promise<number>): Promise<boolean> {
    const current = attempt.current;
    setStatus("checking");
    let total: number;
    try {
      total = await count;
    } catch {
      if (current === attempt.current) setStatus("error");
      return false;
    }
    if (current !== attempt.current) return false;
    setStatus(total === 0 ? "empty" : "idle");
    return total > 0;
  }

  return { status, hasResults, reset };
}
