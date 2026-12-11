/**
 * The distinct values of a list of annotations, in first-seen order.
 * Repeats differ only in supporting text, which the source-evidence view
 * still shows in full.
 */
export function uniqueValues<T>(annotations: { value: T }[] | undefined): T[] {
  return [...new Set(annotations?.map((a) => a.value))];
}
