import { describe, expect, it } from "vitest";
import { matchFilter } from "@/components/filters/filterSearch";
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
