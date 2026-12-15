/**
 * Text for a control's `aria-describedby`. `hidden` keeps it off screen and out of any
 * accessible name, yet screen readers still read it as the description.
 */
export function AccessibleDescription({ id, text }: { id: string; text: string }) {
  return (
    <span id={id} hidden>
      {text}
    </span>
  );
}
