import { useEffect, useRef } from "preact/hooks";
import "./MaintenanceNotice.css";

export function MaintenanceNotice() {
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The notice replaces whatever was focused, so focus moves here and screen readers announce it.
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <div class="maintenance-notice">
      <h1 ref={headingRef} tabIndex={-1} class="maintenance-notice__title">
        We’re down for scheduled maintenance
      </h1>
      <p class="maintenance-notice__text">
        Search and records are temporarily unavailable. This address will work
        again once we’re back, so you can reload it later.
      </p>
      <button
        type="button"
        class="maintenance-notice__retry"
        onClick={() => location.reload()}
      >
        Try again
      </button>
    </div>
  );
}
