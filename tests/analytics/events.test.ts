import { describe, expect, test } from "vitest";
import { FILTER_SEARCH_EVENTS } from "@/analytics/events";

describe("FILTER_SEARCH_EVENTS", () => {
  test("no action name is shared between surfaces", () => {
    const actions = Object.values(FILTER_SEARCH_EVENTS).flatMap((events) =>
      Object.values(events).map(({ action }) => action),
    );
    expect(new Set(actions).size).toBe(actions.length);
  });
});
