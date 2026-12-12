import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError } from "@/api/client";

// "rejected": the search refused the query itself, so a retry can't help.
export type ResultsCheckStatus = "idle" | "checking" | "empty" | "rejected" | "error";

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

  // Calls `apply` once `count` finds results, unless the check was reset
  // meanwhile; in the same step as that test, so no reset can land between.
  async function whenResults(count: Promise<number>, apply: () => void) {
    const current = attempt.current;
    setStatus("checking");
    let total: number;
    try {
      total = await count;
    } catch (error) {
      const rejected = error instanceof ApiError && error.status === 400;
      if (current === attempt.current) setStatus(rejected ? "rejected" : "error");
      return;
    }
    if (current !== attempt.current) return;
    setStatus(total === 0 ? "empty" : "idle");
    if (total > 0) apply();
  }

  return { status, whenResults, reset };
}
