import { describe, expect, it } from "vitest";
import {
  matchFilter,
  matchRange,
  normaliseForSearch,
} from "@/components/filters/filterSearch";
import {
  DEEP_OUTCOME_SCHEME_FIXTURE,
  DOCUMENT_TYPE_SCHEME,
  OUTCOME_SCHEME_FIXTURE,
  URI_ACCESS,
  URI_EDUCATION_FINANCE,
  URI_ENROLMENT,
  URI_LEARNING,
  URI_SCHOOL_FEES,
} from "./fixtures";

describe("matchFilter", () => {
  it("returns null when neither the title nor any value matches", () => {
    expect(
      matchFilter("Document type", DOCUMENT_TYPE_SCHEME.topConcepts, "fees"),
    ).toBeNull();
  });

  it("shows every value when only the title matches", () => {
    expect(
      matchFilter("Document type", DOCUMENT_TYPE_SCHEME.topConcepts, "document"),
    ).toEqual({
      term: "document",
      titleHit: true,
      hits: 0,
      shown: null,
      expanded: new Set(),
    });
  });

  it("shows only the matching values when values match, even if the title also matches", () => {
    expect(
      matchFilter("Outcome", OUTCOME_SCHEME_FIXTURE.topConcepts, "outcome")?.shown,
    ).toEqual(new Set([URI_LEARNING]));
  });

  it("matches a value by its alternate labels", () => {
    const values = [
      { uri: "u:tutoring", label: "Peer tutoring", altLabels: ["Peer mentoring"] },
      { uri: "u:mixed", label: "Mixed methods" },
    ];
    expect(matchFilter("Approach", values, "mentoring")?.shown).toEqual(
      new Set(["u:tutoring"]),
    );
  });

  it("ignores case and accents in the values", () => {
    const values = [
      { uri: "CI", label: "Côte d'Ivoire" },
      { uri: "FR", label: "France" },
    ];
    expect(matchFilter("Country", values, "cote")?.shown).toEqual(
      new Set(["CI"]),
    );
  });

  it("finds a curly apostrophe or an en dash from the typed ' or -", () => {
    const values = [
      { uri: "CI", label: "Côte d’Ivoire" },
      { uri: "teens", label: "15–20 years" },
    ];
    expect(
      matchFilter("Country", values, normaliseForSearch("d'ivoire"))?.shown,
    ).toEqual(new Set(["CI"]));
    expect(
      matchFilter("Age", values, normaliseForSearch("15-20"))?.shown,
    ).toEqual(new Set(["teens"]));
  });

  it("shows a nested match with its ancestors opened", () => {
    expect(
      matchFilter("Outcome", DEEP_OUTCOME_SCHEME_FIXTURE.topConcepts, "fees"),
    ).toEqual({
      term: "fees",
      titleHit: false,
      hits: 1,
      shown: new Set([URI_ACCESS, URI_EDUCATION_FINANCE, URI_SCHOOL_FEES]),
      expanded: new Set([URI_ACCESS, URI_EDUCATION_FINANCE, URI_SCHOOL_FEES]),
    });
  });

  it("shows a matched concept's descendants without opening them", () => {
    expect(
      matchFilter("Outcome", DEEP_OUTCOME_SCHEME_FIXTURE.topConcepts, "access"),
    ).toEqual({
      term: "access",
      titleHit: false,
      hits: 1,
      shown: new Set([
        URI_ACCESS,
        URI_EDUCATION_FINANCE,
        URI_SCHOOL_FEES,
        URI_ENROLMENT,
      ]),
      expanded: new Set([URI_ACCESS]),
    });
  });
});

describe("matchRange", () => {
  it("maps a match ignoring case and accents back to the original text", () => {
    expect(matchRange("São Tomé and Príncipe", "tome")).toEqual([4, 8]);
  });

  it("keeps whole characters: a decomposed accent, or both halves of an emoji", () => {
    expect(matchRange("Co\u0302te d'Ivoire", "co")).toEqual([0, 3]);
    expect(matchRange("Go \u{1F680} now", "go \u{1F680}")).toEqual([0, 5]);
  });

  it("finds the first occurrence, or nothing", () => {
    expect(matchRange("Learning to learn", "learn")).toEqual([0, 5]);
    expect(matchRange("Learning to learn", "teach")).toBeNull();
  });
});
