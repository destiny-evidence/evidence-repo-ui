/**
 * The embedded fonts glyph-encode text in the PDF bytes, so tests read what the
 * builders hand to `doc.text()` instead. Wire up with
 * `vi.mock("jspdf", async (io) => (await import("./recordPdfText")).recordingJsPdf(io))`.
 */
export const pdfText: string[] = [];

export async function recordingJsPdf(
  importOriginal: <T>() => Promise<T>,
): Promise<typeof import("jspdf")> {
  const actual = await importOriginal<typeof import("jspdf")>();
  function jsPDF(...args: ConstructorParameters<typeof actual.jsPDF>) {
    const doc = new actual.jsPDF(...args);
    const text = doc.text;
    doc.text = function (this: unknown, t: string | string[], ...rest: unknown[]) {
      pdfText.push(...[t].flat());
      return (text as (...a: unknown[]) => typeof doc).call(this, t, ...rest);
    } as typeof doc.text;
    return doc;
  }
  return { ...actual, jsPDF, default: jsPDF } as unknown as typeof import("jspdf");
}

/** The header text drawn just before the "this search" link, if there is a link. */
export function textBeforeSearchLink(): string | undefined {
  const i = pdfText.indexOf("this search");
  return i > 0 ? pdfText[i - 1] : undefined;
}
