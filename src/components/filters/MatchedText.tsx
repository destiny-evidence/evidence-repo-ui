import { matchRange } from "./filterSearch";
import "./MatchedText.css";

interface MatchedTextProps {
  text: string;
  term?: string;
}

/** `text` with the first occurrence of the filter search's term marked. */
export function MatchedText({ text, term }: MatchedTextProps) {
  const range = term ? matchRange(text, term) : null;
  if (!range) return <>{text}</>;
  const [start, end] = range;
  return (
    <>
      {text.slice(0, start)}
      <mark class="matched-text">{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  );
}
