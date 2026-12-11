import { TagGroup } from "../common/TagGroup";
import { SourceEvidenceToggle } from "./SourceEvidenceToggle";
import { evidenceFrom } from "@/services/sourceEvidence";
import { conceptsToTags } from "@/services/conceptLabels";
import { countryName } from "@/utils/country";
import type { ContextData, StringAnnotation } from "@/types/investigation";

interface ContextDetailsProps {
  context: ContextData;
  labels: Map<string, string>;
  broader: Map<string, string>;
  definitions?: Map<string, string>;
}

function collectEvidence(context: ContextData) {
  return [
    ...evidenceFrom("Level", context.educationLevels),
    ...evidenceFrom("Setting", context.settings),
    ...evidenceFrom("Participants", context.participants),
    ...evidenceFrom("Country", context.countries),
    ...evidenceFrom("Region", context.countryLevel1s),
  ];
}

function uniqueValues(annotations: StringAnnotation[] | undefined): string[] {
  return [...new Set(annotations?.map((a) => a.value))];
}

export function ContextDetails({
  context,
  labels,
  broader,
  definitions,
}: ContextDetailsProps) {
  const levelTags = conceptsToTags(
    context.educationLevels,
    labels,
    broader,
    definitions,
  );
  const settingTags = conceptsToTags(
    context.settings,
    labels,
    broader,
    definitions,
  );
  const participantTags = uniqueValues(context.participants);
  const countries = uniqueValues(context.countries);
  const regions = uniqueValues(context.countryLevel1s);
  const evidenceEntries = collectEvidence(context);

  return (
    <>
      <div class="lg-field-grid">
        {levelTags.length > 0 && <TagGroup label="Level" tags={levelTags} />}
        {settingTags.length > 0 && <TagGroup label="Setting" tags={settingTags} />}
        {participantTags.length > 0 && (
          <TagGroup label="Participants" tags={participantTags} />
        )}
        {countries.length > 0 && (
          <div class="lg-field">
            <span class="lg-label">Country</span>
            <span>{countries.map(countryName).join(", ")}</span>
          </div>
        )}
        {regions.length > 0 && (
          <div class="lg-field">
            <span class="lg-label">Region</span>
            <span>{regions.join(", ")}</span>
          </div>
        )}
      </div>
      <SourceEvidenceToggle entries={evidenceEntries} />
    </>
  );
}
