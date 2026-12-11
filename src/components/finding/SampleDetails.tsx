import { TagGroup } from "../common/TagGroup";
import { SourceEvidenceToggle } from "./SourceEvidenceToggle";
import { evidenceFrom } from "@/services/sourceEvidence";
import { conceptsToTags } from "@/services/conceptLabels";
import { uniqueValues } from "@/services/codedValues";
import type { FindingData } from "@/types/investigation";

type SampleFields = Pick<
  FindingData,
  "sampleSizes" | "attritions" | "costs" | "groupDifferences" | "sampleFeatures"
>;

interface SampleDetailsProps {
  finding: SampleFields;
  labels: Map<string, string>;
  broader: Map<string, string>;
  definitions?: Map<string, string>;
}

function collectEvidence(finding: SampleFields) {
  return [
    ...evidenceFrom("Size", finding.sampleSizes),
    ...evidenceFrom("Attrition", finding.attritions),
    ...evidenceFrom("Cost", finding.costs),
    ...evidenceFrom("Group differences", finding.groupDifferences),
    ...evidenceFrom("Features", finding.sampleFeatures),
  ];
}

export function SampleDetails({
  finding,
  labels,
  broader,
  definitions,
}: SampleDetailsProps) {
  const featureTags = conceptsToTags(
    finding.sampleFeatures,
    labels,
    broader,
    definitions,
  );
  const evidenceEntries = collectEvidence(finding);
  const sampleSizes = uniqueValues(finding.sampleSizes);
  const attritions = uniqueValues(finding.attritions);
  const costs = uniqueValues(finding.costs);
  const groupDifferences = uniqueValues(finding.groupDifferences);

  const hasAny =
    sampleSizes.length ||
    attritions.length ||
    costs.length ||
    groupDifferences.length ||
    featureTags.length > 0;
  if (!hasAny) return null;

  return (
    <>
      <div class="sample-details__grid lg-field-grid">
        {sampleSizes.length > 0 && (
          <div class="sample-details__field lg-field">
            <span class="sample-details__field-label lg-label">Size</span>
            <span>{sampleSizes.join("; ")}</span>
          </div>
        )}
        {featureTags.length > 0 && (
          <TagGroup label="Features" tags={featureTags} />
        )}
        {attritions.length > 0 && (
          <div class="sample-details__field lg-field">
            <span class="sample-details__field-label lg-label">Attrition</span>
            <span>{attritions.join("; ")}</span>
          </div>
        )}
        {costs.length > 0 && (
          <div class="sample-details__field lg-field">
            <span class="sample-details__field-label lg-label">Cost</span>
            <span>{costs.join("; ")}</span>
          </div>
        )}
        {groupDifferences.length > 0 && (
          <div class="sample-details__field sample-details__field--wide lg-field">
            <span class="sample-details__field-label lg-label">Group differences</span>
            <span>{groupDifferences.join("; ")}</span>
          </div>
        )}
      </div>
      <SourceEvidenceToggle entries={evidenceEntries} />
    </>
  );
}
